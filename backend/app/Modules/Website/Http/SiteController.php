<?php

namespace App\Modules\Website\Http;

use App\Http\Controllers\Controller;
use App\Modules\Platform\PlatformSettings;
use App\Modules\PlatformFinance\Billing;
use App\Modules\PlatformFinance\Catalog;
use App\Modules\Support\Notifier;
use App\Modules\Website\Models\WebsiteInquiry;
use App\Support\Idempotency\Idempotency;
use App\Support\Mail\EmailProvider;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;
use Throwable;

/** The public website: what it may show (active plans, contact details, sign-in addresses) and its two forms. No sign-in. */
class SiteController extends Controller
{
    public function show(): JsonResponse
    {
        $plans = DB::table('platform_plans')->where('is_active', true)->orderBy('sort')->orderBy('id')->get(['id', 'name', 'description', 'features']);
        $prices = DB::table('platform_plan_prices')->whereIn('plan_id', $plans->pluck('id'))->get()->groupBy('plan_id');
        $limits = DB::table('platform_plan_limits')->whereIn('plan_id', $plans->pluck('id'))->get()->groupBy('plan_id');
        $settings = PlatformSettings::all();

        // Objects, not lists, even when empty: the website reads these by key.
        return response()->json(['data' => [
            'plans' => $plans->map(fn ($p) => [
                'name' => $p->name, 'description' => $p->description, 'features' => json_decode((string) $p->features, true) ?? [],
                'prices' => (object) $prices->get($p->id, collect())->pluck('amount_minor', 'interval')->map(fn ($v) => (int) $v)->all(),
                'limits' => (object) $limits->get($p->id, collect())->pluck('value', 'key')->map(fn ($v) => $v === null ? null : (int) $v)->all(),
            ])->all(),
            'currency' => Billing::currency(),
            'catalog' => ['limits' => Catalog::limits(), 'features' => Catalog::features()],
            'contact' => collect(['email', 'phone', 'address', 'hours'])->mapWithKeys(fn (string $k) => [$k => $settings["site_$k"] ?: null])->all(),
            'portals' => ['restaurant' => rtrim((string) config('dineflow.dashboard_url'), '/'), 'platform' => rtrim((string) config('dineflow.platform_url'), '/')],
        ]]);
    }

    public function store(Request $request, EmailProvider $mail): JsonResponse
    {
        $key = Idempotency::key($request);
        $demo = $request->input('kind') === 'demo';
        $data = $request->validate([
            'kind' => ['required', Rule::in(WebsiteInquiry::KINDS)],
            'topic' => [$demo ? 'exclude' : 'required', Rule::in(WebsiteInquiry::TOPICS)],
            'name' => ['required', 'string', 'max:80'],
            'email' => ['required', 'email', 'max:160'],
            'phone' => [$demo ? 'required' : 'nullable', 'string', 'max:32', 'regex:/\A\+?[0-9][0-9 ()\-]{5,30}\z/'],
            'restaurant_name' => [$demo ? 'required' : 'nullable', 'string', 'max:120'],
            'restaurant_type' => [$demo ? 'required' : 'exclude', Rule::in(WebsiteInquiry::TYPES)],
            'branches' => [$demo ? 'required' : 'exclude', 'integer', 'min:1', 'max:1000'],
            'preferred_time' => [$demo ? 'nullable' : 'exclude', 'string', 'max:120'],
            'message' => [$demo ? 'nullable' : 'required', 'string', $demo ? 'min:0' : 'min:10', 'max:3000'],
            // Hidden from people; a form-filling bot fills it. Refused openly, never reported as sent.
            'fax_number' => ['prohibited'],
        ]);
        ksort($data);
        $hash = hash('sha256', (string) json_encode($data));

        [$inquiry, $created] = DB::transaction(function () use ($key, $hash, $data) {
            // Serialises a double click or a retry, so one message is stored once.
            DB::select('select pg_advisory_xact_lock(7004, hashtext(?))', [$key]);
            $existing = Idempotency::replay(WebsiteInquiry::query(), $key, fn (WebsiteInquiry $i) => $i->request_hash === $hash, 'This form was already sent. Reload the page to send another message.');
            if ($existing !== null) {
                return [$existing, false];
            }
            $inquiry = WebsiteInquiry::create($data + ['public_id' => (string) Str::ulid(), 'idempotency_key' => $key, 'request_hash' => $hash, 'status' => 'new']);
            $who = $inquiry->restaurant_name ?: $inquiry->name;
            Notifier::platform('support.view', 'website_inquiry', ($inquiry->kind === 'demo' ? 'Demo request from ' : 'Website message from ').$who, '/support/website/'.$inquiry->public_id, null);

            return [$inquiry, true];
        });
        if ($created) {
            $this->emailCopy($inquiry, $mail);
        }

        return response()->json(['data' => ['reference' => $inquiry->reference(), 'kind' => $inquiry->kind]], $created ? 201 : 200);
    }

    /** A copy to DineFlow's own inbox when one is set. The inquiry is already stored, so a mail failure never loses it. */
    private function emailCopy(WebsiteInquiry $i, EmailProvider $mail): void
    {
        $to = PlatformSettings::get('inquiry_email');
        if ($to === '') {
            return;
        }
        $lines = array_filter([
            'Reference' => $i->reference(), 'Topic' => $i->topic, 'Name' => $i->name, 'Email' => $i->email, 'Phone' => $i->phone, 'Restaurant' => $i->restaurant_name,
            'Type' => $i->restaurant_type, 'Branches' => $i->branches, 'Preferred time' => $i->preferred_time,
        ], fn ($v) => $v !== null && $v !== '');
        $text = implode("\n", array_map(fn ($k, $v) => "$k: $v", array_keys($lines), $lines))."\n\n".($i->message ?? '')."\n";
        try {
            $mail->send($to, ($i->kind === 'demo' ? 'Demo request ' : 'Website message ').$i->reference(), $text);
        } catch (Throwable $e) {
            report($e);
        }
    }
}
