<?php

namespace App\Modules\Platform;

use App\Modules\Platform\Messaging\MessageSender;
use App\Support\Ai\AiHealth;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Queue;
use Illuminate\Support\Facades\Storage;
use Throwable;

/**
 * Live health checks, deployment readiness and recent errors. Every value is measured when asked; nothing is stored or
 * guessed. No secret, address or exception message is returned, only whether something works.
 */
class Monitoring
{
    public const HEARTBEAT = 'scheduler_heartbeat';

    public function __construct(private readonly MessageSender $sender) {}

    /** @return list<array{key: string, label: string, status: string, detail: string}> status: ok | warn | fail */
    public function checks(): array
    {
        return [
            $this->check('database', 'Database', function () {
                DB::select('select 1');

                return ['ok', 'Answering'];
            }),
            $this->check('cache', 'Cache', function () {
                Cache::put('dineflow:health', '1', 30);

                return Cache::get('dineflow:health') === '1' ? ['ok', 'Reads back what it writes'] : ['fail', 'Does not keep values'];
            }),
            $this->check('queue', 'Background jobs', function () {
                $waiting = Queue::size();
                $failed = DB::table('failed_jobs')->where('failed_at', '>=', now()->subDay())->count();

                return [$failed > 0 || $waiting > 100 ? 'warn' : 'ok', "$waiting waiting, $failed failed in 24 hours"];
            }),
            $this->check('scheduler', 'Scheduled tasks', function () {
                $last = PlatformSettings::get(self::HEARTBEAT);
                if ($last === '') {
                    return ['warn', 'Never ran. Start the scheduler service.'];
                }
                $minutes = (int) abs(now()->diffInMinutes($last));

                return [$minutes <= 5 ? 'ok' : 'fail', "Last ran $minutes minutes ago"];
            }),
            $this->check('storage', 'File storage', function () {
                $disk = Storage::disk('public');
                $disk->put('health.txt', 'ok');
                $read = $disk->get('health.txt');
                $disk->delete('health.txt');

                return $read === 'ok' ? ['ok', 'Writable'] : ['fail', 'Not writable'];
            }),
            $this->check('disk', 'Disk space', function () {
                $free = disk_free_space(storage_path());
                $total = disk_total_space(storage_path());
                if (! $free || ! $total) {
                    return ['warn', 'Could not be measured'];
                }
                $percent = (int) round($free / $total * 100);

                return [$percent < 5 ? 'fail' : ($percent < 15 ? 'warn' : 'ok'), "$percent% free"];
            }),
            $this->check('ai', 'AI waiter service', function () {
                return AiHealth::answers() ? ['ok', 'Answering'] : ['fail', 'Not answering'];
            }),
            ...array_map(fn (string $channel) => $this->channel($channel), MessageSender::CHANNELS),
        ];
    }

    /** What has to be filled in before a real launch. Says only set or not set. @return list<array{label: string, ready: bool}> */
    public function readiness(): array
    {
        $https = fn (string $key) => str_starts_with((string) config($key), 'https://');
        $slots = DB::table('platform_credentials')->where('is_active', true)->where('is_test', false)->pluck('provider')->unique()->all();

        return [
            ['label' => 'Production mode', 'ready' => app()->isProduction()],
            ['label' => 'Debug mode off', 'ready' => ! config('app.debug')],
            ['label' => 'Encryption key for credentials', 'ready' => Vault::ready()],
            ['label' => 'Guest app on https', 'ready' => $https('dineflow.customer_url')],
            ['label' => 'Restaurant dashboard on https', 'ready' => $https('dineflow.dashboard_url')],
            ['label' => 'Platform app on https', 'ready' => $https('dineflow.platform_url')],
            ['label' => 'Domains and server recorded in Settings', 'ready' => PlatformSettings::get('app_domain') !== '' && PlatformSettings::get('server_address') !== ''],
            ['label' => 'Live SSLCommerz credentials', 'ready' => in_array('sslcommerz', $slots, true)],
            ['label' => 'Live SMS credentials', 'ready' => in_array('sms', $slots, true)],
            ['label' => 'No test providers selected', 'ready' => ! in_array('mock', [
                PlatformSettings::get('payment_provider'), PlatformSettings::get('sms_provider'),
                PlatformSettings::get('whatsapp_provider'), PlatformSettings::get('email_provider'),
                (string) config('dineflow.drivers.sms'), (string) config('dineflow.drivers.payment'),
            ], true)],
        ];
    }

    /** @return array{jobs: list<array{job: string, error: string, at: string}>, ai_failures: int, ai_requests: int, server_errors: int, ai_latency_ms: int, message_failures: int, failed_logins: int} */
    public function errors(): array
    {
        $jobs = DB::table('failed_jobs')->orderByDesc('id')->limit(10)->get(['payload', 'exception', 'failed_at'])->map(fn ($j) => [
            'job' => (string) (json_decode((string) $j->payload, true)['displayName'] ?? 'Job'),
            // Only the exception's class: its message could carry personal data or a secret.
            'error' => trim(explode(':', explode("\n", (string) $j->exception)[0])[0]),
            'at' => substr((string) $j->failed_at, 0, 16),
        ])->all();

        return [
            'jobs' => array_values($jobs),
            'server_errors' => (int) Cache::get('dineflow:errors:'.now()->toDateString(), 0),
            'ai_latency_ms' => (int) DB::table('assistant_usage')->where('created_at', '>=', now()->subDay())->where('status', 'ok')->avg('latency_ms'),
            'ai_requests' => DB::table('assistant_usage')->where('created_at', '>=', now()->subDay())->count(),
            'ai_failures' => DB::table('assistant_usage')->where('created_at', '>=', now()->subDay())->where('status', '<>', 'ok')->count(),
            'message_failures' => DB::table('platform_messages')->where('created_at', '>=', now()->subWeek())->where('status', 'failed')->count(),
            'failed_logins' => DB::table('platform_audit_logs')->where('created_at', '>=', now()->subDay())->where('action', 'login_failed')->count(),
        ];
    }

    /** @return array{key: string, label: string, status: string, detail: string} */
    private function channel(string $channel): array
    {
        $labels = ['sms' => 'SMS provider', 'whatsapp' => 'WhatsApp provider', 'email' => 'Email provider'];
        $s = $this->sender->status($channel);

        return ['key' => $channel, 'label' => $labels[$channel], 'status' => $s['ready'] && ! $s['is_test'] ? 'ok' : ($s['ready'] ? 'warn' : 'fail'), 'detail' => $s['note']];
    }

    /**
     * @param  callable(): array{0: string, 1: string}  $probe
     * @return array{key: string, label: string, status: string, detail: string}
     */
    private function check(string $key, string $label, callable $probe): array
    {
        $start = hrtime(true);
        try {
            [$status, $detail] = $probe();
            $detail .= ' ('.(int) ((hrtime(true) - $start) / 1e6).' ms)';
        } catch (Throwable) {
            [$status, $detail] = ['fail', 'Not reachable'];
        }

        return ['key' => $key, 'label' => $label, 'status' => $status, 'detail' => $detail];
    }
}
