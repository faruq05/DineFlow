<?php

namespace App\Modules\Platform\Http;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Platform\Audit;
use App\Modules\Platform\Models\PlatformAuditLog;
use App\Modules\Platform\PlatformStats;
use App\Modules\Tenancy\Models\Tenant;
use App\Support\Mail\EmailProvider;
use Carbon\CarbonImmutable;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Password;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use Throwable;

/**
 * DineFlow's view of every restaurant, and the few things a platform admin may do to one.
 * Tenant scopes are not used here on purpose: every route is limited to platform admins.
 * Nothing in these responses carries a guest's name, phone or a restaurant's secrets.
 */
class RestaurantController extends Controller
{
    public function index(Request $request, PlatformStats $stats): JsonResponse
    {
        $days = $this->days($request);

        return response()->json(['data' => $stats->rows($days)->values()->map(fn (array $r) => $this->listItem($r))->all()]);
    }

    public function show(Request $request, string $restaurant, PlatformStats $stats): JsonResponse
    {
        $tenant = $this->find($restaurant);
        $days = $this->days($request);
        $row = $stats->rows($days, $tenant->id)->get($tenant->id);
        abort_if($row === null, 404);
        $since = CarbonImmutable::now('UTC')->subDays($days)->toDateTimeString();
        $zone = $tenant->timezone;

        $byStatus = DB::table('orders')->where('tenant_id', $tenant->id)->where('created_at', '>=', $since)
            ->selectRaw('status, count(*) as c')->groupBy('status')->pluck('c', 'status');
        $hours = DB::select("
            select cast(extract(hour from created_at at time zone 'UTC' at time zone ?) as int) as hour, count(*) as orders
            from orders where tenant_id = ? and status <> 'Cancelled' and created_at >= ? group by hour order by hour", [$zone, $tenant->id, $since]);
        $dishes = DB::table('order_items')->join('orders', 'orders.id', '=', 'order_items.order_id')
            ->where('orders.tenant_id', $tenant->id)->where('orders.status', '<>', 'Cancelled')->where('orders.created_at', '>=', $since)
            ->selectRaw('order_items.name, sum(order_items.qty) as qty, sum(order_items.qty * order_items.unit_price_minor) as revenue')
            ->groupBy('order_items.name')->orderByDesc('qty')->limit(8)->get();
        $paid = DB::table('payments')->where('tenant_id', $tenant->id)->where('status', 'Paid')->where('paid_at', '>=', $since)
            ->selectRaw('method, sum(amount_minor) as amount')->groupBy('method')->pluck('amount', 'method');
        $refunded = (int) DB::table('payments')->where('tenant_id', $tenant->id)->where('status', 'Refunded')->where('refunded_at', '>=', $since)->sum('amount_minor');
        $roles = DB::table('users')->where('tenant_id', $tenant->id)->selectRaw('role, count(*) as c')->groupBy('role')->pluck('c', 'role');
        $recent = PlatformAuditLog::query()->where('restaurant_id', $tenant->id)->latest('id')->limit(10)->get();

        return response()->json(['data' => $this->listItem($row) + [
            'timezone' => $tenant->timezone,
            'locale' => $tenant->locale,
            'profile' => $tenant->profile(),
            'suspended_at' => $tenant->suspended_at?->toIso8601String(),
            'suspended_reason' => $tenant->suspended_reason,
            'online_payments_enabled' => $tenant->online_payments_enabled,
            'otp_enabled' => $tenant->otp_enabled,
            'owners' => User::query()->where('tenant_id', $tenant->id)->where('role', 'owner')->orderBy('id')->get(['name', 'email'])
                ->map(fn (User $u) => ['name' => $u->name, 'email' => $u->email])->all(),
            'staff_by_role' => ['owner' => (int) ($roles['owner'] ?? 0), 'waiter' => (int) ($roles['waiter'] ?? 0), 'kitchen' => (int) ($roles['kitchen'] ?? 0)],
            'items_available' => DB::table('menu_items')->where('tenant_id', $tenant->id)->where('is_available', true)->count(),
            'tables_with_qr' => DB::table('dining_tables')->where('tenant_id', $tenant->id)->whereNotNull('qr_token_hash')->count(),
            'sales_all' => $row['sales_all'],
            'orders_by_status' => $byStatus,
            'daily' => array_map(fn (array $d) => ['date' => $d['date'], 'orders' => $d['orders'], 'sales' => (int) ($d['sales'][$tenant->currency] ?? 0)], $stats->daily($days, $zone, $tenant->id)),
            'peak_hours' => array_map(fn ($h) => ['hour' => (int) $h->hour, 'orders' => (int) $h->orders], $hours),
            'top_dishes' => $dishes->map(fn ($d) => ['name' => $d->name, 'qty' => (int) $d->qty, 'revenue' => (int) $d->revenue])->all(),
            'collected' => ['cash' => (int) ($paid['cash'] ?? 0), 'card' => (int) ($paid['card'] ?? 0), 'online' => (int) ($paid['online'] ?? 0), 'refunded' => $refunded],
            'ai' => $row['ai'],
            'recent_actions' => $recent->map(fn (PlatformAuditLog $l) => $this->logItem($l))->all(),
            'rules' => PlatformStats::rules(),
            'unavailable' => ['plan', 'subscription', 'sms_usage', 'whatsapp_usage'],
        ]]);
    }

    /** Creates a restaurant and its owner. The owner picks their own password from an emailed link: no password is ever shown. */
    public function store(Request $request, EmailProvider $mail): JsonResponse
    {
        $data = $request->validate([
            'restaurant_name' => ['required', 'string', 'max:120'],
            'owner_name' => ['required', 'string', 'max:120'],
            'owner_email' => ['required', 'email', 'max:190', 'unique:users,email'],
            'currency' => ['sometimes', 'string', 'size:3'],
            'timezone' => ['sometimes', 'string', 'timezone'],
            'locale' => ['sometimes', 'in:en,bn'],
        ]);

        [$tenant, $owner] = DB::transaction(function () use ($data) {
            $tenant = Tenant::create([
                'name' => $data['restaurant_name'],
                'slug' => Tenant::makeSlug($data['restaurant_name']),
                'currency' => strtoupper($data['currency'] ?? 'BDT'),
                'timezone' => $data['timezone'] ?? 'Asia/Dhaka',
                'locale' => $data['locale'] ?? 'en',
            ]);
            $owner = new User(['name' => $data['owner_name'], 'email' => $data['owner_email'], 'password' => Str::random(48)]);
            $owner->tenant_id = $tenant->id;
            $owner->role = 'owner';
            $owner->save();

            return [$tenant, $owner];
        });
        Audit::record($request, 'restaurant_created', $tenant);
        $sent = $this->invite($owner, $tenant, $mail);

        return response()->json(['data' => ['id' => $tenant->public_id, 'name' => $tenant->name, 'invite_sent' => $sent]], 201);
    }

    public function update(Request $request, string $restaurant): JsonResponse
    {
        $tenant = $this->find($restaurant);
        $data = $request->validate([
            'name' => ['sometimes', 'string', 'max:120'],
            'timezone' => ['sometimes', 'string', 'timezone'],
            'locale' => ['sometimes', 'in:en,bn'],
        ]);
        $changed = [];
        foreach ($data as $field => $value) {
            if ($tenant->{$field} !== $value) {
                $changed[$field] = ['from' => $tenant->{$field}, 'to' => $value];
                $tenant->{$field} = $value;
            }
        }
        if ($changed !== []) {
            $tenant->save();
            Audit::record($request, 'restaurant_updated', $tenant, ['changed' => $changed]);
        }

        return response()->json(['data' => ['id' => $tenant->public_id, 'name' => $tenant->name, 'status' => $tenant->status]]);
    }

    public function suspend(Request $request, string $restaurant): JsonResponse
    {
        $tenant = $this->find($restaurant);
        $data = $request->validate(['reason' => ['nullable', 'string', 'max:200']]);
        if ($tenant->status !== 'active') {
            throw ValidationException::withMessages(['status' => ['This restaurant is already suspended.']]);
        }
        $tenant->status = 'suspended';
        $tenant->suspended_at = now();
        $tenant->suspended_reason = $data['reason'] ?? null;
        $tenant->save();
        // Signs every staff member out at once. Their data and orders stay as they are.
        User::query()->where('tenant_id', $tenant->id)->get()->each(fn (User $u) => $u->tokens()->delete());
        Audit::record($request, 'restaurant_suspended', $tenant, array_filter(['reason' => $data['reason'] ?? null]));

        return response()->json(['data' => ['id' => $tenant->public_id, 'status' => $tenant->status]]);
    }

    public function activate(Request $request, string $restaurant): JsonResponse
    {
        $tenant = $this->find($restaurant);
        if ($tenant->status === 'active') {
            throw ValidationException::withMessages(['status' => ['This restaurant is already active.']]);
        }
        $tenant->status = 'active';
        $tenant->suspended_at = null;
        $tenant->suspended_reason = null;
        $tenant->save();
        Audit::record($request, 'restaurant_activated', $tenant);

        return response()->json(['data' => ['id' => $tenant->public_id, 'status' => $tenant->status]]);
    }

    /** Turns guests' online payment on or off for one restaurant. Money already paid stays recorded and refundable. */
    public function onlinePayments(Request $request, string $restaurant): JsonResponse
    {
        $tenant = $this->find($restaurant);
        $enabled = (bool) $request->validate(['enabled' => ['required', 'boolean']])['enabled'];
        if ($tenant->online_payments_enabled !== $enabled) {
            $tenant->online_payments_enabled = $enabled;
            $tenant->save();
            Audit::record($request, $enabled ? 'online_payments_enabled' : 'online_payments_disabled', $tenant);
        }

        return response()->json(['data' => ['id' => $tenant->public_id, 'online_payments_enabled' => $enabled]]);
    }

    /** Turns the guest phone code (OTP) on or off for one restaurant. */
    public function otp(Request $request, string $restaurant): JsonResponse
    {
        $tenant = $this->find($restaurant);
        $enabled = (bool) $request->validate(['enabled' => ['required', 'boolean']])['enabled'];
        if ($tenant->otp_enabled !== $enabled) {
            $tenant->otp_enabled = $enabled;
            $tenant->save();
            Audit::record($request, $enabled ? 'otp_enabled' : 'otp_disabled', $tenant);
        }

        return response()->json(['data' => ['id' => $tenant->public_id, 'otp_enabled' => $enabled]]);
    }

    /** Sends the first owner a fresh link to choose a password (for a lost or expired invitation). */
    public function invitation(Request $request, string $restaurant, EmailProvider $mail): JsonResponse
    {
        $tenant = $this->find($restaurant);
        $owner = User::query()->where('tenant_id', $tenant->id)->where('role', 'owner')->orderBy('id')->first();
        abort_if($owner === null, 404, 'This restaurant has no owner account.');
        $sent = $this->invite($owner, $tenant, $mail);
        Audit::record($request, 'owner_invited', $tenant);

        return response()->json(['data' => ['invite_sent' => $sent]]);
    }

    private function find(string $publicId): Tenant
    {
        return Tenant::query()->where('public_id', $publicId)->firstOrFail();
    }

    private function days(Request $request): int
    {
        return (int) ($request->validate(['days' => ['nullable', 'in:7,30,90']])['days'] ?? 30);
    }

    private function invite(User $owner, Tenant $tenant, EmailProvider $mail): bool
    {
        // After "#" the token stays in the browser: it never reaches a server log.
        $link = rtrim((string) config('dineflow.dashboard_url'), '/').'/reset-password#'.http_build_query(['token' => Password::broker()->createToken($owner), 'email' => $owner->email]);
        try {
            $mail->send($owner->email, "Your DineFlow account for {$tenant->name}", "Hello {$owner->name},\n\n{$tenant->name} is now set up on DineFlow.\n\nChoose your password here (the link works once, for 60 minutes):\n$link\n\nIf you were not expecting this, you can ignore this email.\n");

            return true;
        } catch (Throwable $e) {
            report($e);

            return false;
        }
    }

    /**
     * @param  array<string, mixed>  $r
     * @return array<string, mixed>
     */
    private function listItem(array $r): array
    {
        /** @var Tenant $t */
        $t = $r['tenant'];

        return [
            'id' => $t->public_id,
            'name' => $t->name,
            'slug' => $t->slug,
            'currency' => $t->currency,
            'status' => $t->status,
            'created_at' => $t->created_at->toIso8601String(),
            'staff' => $r['staff'],
            'tables' => $r['tables'],
            'menu_items' => $r['menu_items'],
            'orders' => $r['orders_all'],
            'last_order_at' => $r['last_order_at']?->toIso8601String(),
            'period' => [
                'orders' => $r['orders'], 'sales' => $r['sales'], 'cancelled' => $r['cancelled'], 'average_order' => $r['average_order'],
                'previous_orders' => $r['prev_orders'], 'trend_percent' => $r['trend_percent'],
                'reviews' => $r['reviews'], 'rating' => $r['rating'],
                'ai_requests' => $r['ai']['requests'], 'ai_failed' => $r['ai']['failed'],
            ],
            'flags' => $r['flags'],
        ];
    }

    /** @return array<string, mixed> */
    private function logItem(PlatformAuditLog $l): array
    {
        return ['id' => $l->id, 'at' => $l->created_at->toIso8601String(), 'actor' => $l->actor_name, 'action' => $l->action, 'restaurant' => $l->restaurant_name, 'meta' => $l->meta];
    }
}
