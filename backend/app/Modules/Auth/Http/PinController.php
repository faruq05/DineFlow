<?php

namespace App\Modules\Auth\Http;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Auth\Models\StaffDevice;
use App\Modules\Tenancy\Models\Tenant;
use App\Support\Tenancy\TenantContext;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use Laravel\Sanctum\PersonalAccessToken;

/**
 * Staff PIN sign-in. The owner enrols a device with a one-time code and gives waiters and kitchen
 * staff a PIN; on an enrolled device they pick their name and type the PIN. Owners never use a PIN.
 */
class PinController extends Controller
{
    private const MAX_WRONG = 5;

    /** A PIN sign-in lasts about one long shift. */
    private const SESSION_HOURS = 16;

    // ---- Owner: devices and PINs (dashboard, tenant from the signed-in owner) ----

    public function devices(): JsonResponse
    {
        $devices = StaffDevice::query()->whereNull('revoked_at')->orderBy('id')->get();

        return response()->json(['data' => $devices->map(fn (StaffDevice $d) => $this->payload($d))]);
    }

    /** Creates a device and returns its enrolment code once. The code works for 30 minutes. */
    public function addDevice(Request $request): JsonResponse
    {
        $data = $request->validate(['name' => ['required', 'string', 'max:80']]);
        $code = strtoupper(Str::random(8));
        $device = StaffDevice::create([
            'name' => $data['name'], 'code_hash' => hash('sha256', $code), 'code_expires_at' => now()->addMinutes(30),
        ]);

        return response()->json(['data' => $this->payload($device), 'code' => $code], 201);
    }

    public function revokeDevice(string $id): JsonResponse
    {
        $device = StaffDevice::query()->findOrFail($id);
        $device->update(['revoked_at' => now(), 'token_hash' => null]);
        // A lost tablet must not stay signed in.
        PersonalAccessToken::query()->where('name', self::tokenName($device->id))->delete();

        return response()->json(['ok' => true]);
    }

    public function setPin(Request $request, TenantContext $context, string $id): JsonResponse
    {
        $data = $request->validate(['pin' => ['nullable', 'digits_between:4,6']]);
        $user = User::query()->where('tenant_id', $context->requireId())->whereIn('role', ['waiter', 'kitchen'])->findOrFail($id);
        $user->pin_hash = isset($data['pin']) ? Hash::make($data['pin']) : null;
        $user->save();
        // A new or removed PIN ends the sessions the old one opened.
        $user->tokens()->where('name', 'like', 'staff-pin:%')->delete();
        Cache::forget($this->lockKey($user->id));

        return response()->json(['ok' => true, 'has_pin' => $user->pin_hash !== null]);
    }

    // ---- Device and staff (public, throttled) ----

    /** Trades the one-time code for the device's secret. */
    public function enrol(Request $request): JsonResponse
    {
        $data = $request->validate(['code' => ['required', 'string', 'max:20']]);
        $device = StaffDevice::query()->withoutGlobalScope('tenant')
            ->where('code_hash', hash('sha256', strtoupper(trim($data['code']))))
            ->whereNull('enrolled_at')->whereNull('revoked_at')->where('code_expires_at', '>', now())->first();
        if (! $device) {
            throw ValidationException::withMessages(['code' => ['This code is wrong or has expired. Ask the owner for a new one.']]);
        }
        $secret = Str::random(48);
        $device->update(['token_hash' => hash('sha256', $secret), 'enrolled_at' => now(), 'code_hash' => hash('sha256', Str::random(40))]);

        return response()->json(['device_token' => $secret, 'restaurant' => $this->restaurant($device)]);
    }

    /** The names to pick from on an enrolled device: staff with a PIN. */
    public function staff(Request $request): JsonResponse
    {
        $device = $this->device($request);
        $users = User::query()->where('tenant_id', $device->tenant_id)->whereIn('role', ['waiter', 'kitchen'])->whereNotNull('pin_hash')->orderBy('name')->get();

        return response()->json([
            'restaurant' => $this->restaurant($device),
            'data' => $users->map(fn (User $u) => ['id' => $u->id, 'name' => $u->name, 'role' => $u->role]),
        ]);
    }

    public function login(Request $request): JsonResponse
    {
        $device = $this->device($request);
        $data = $request->validate(['user_id' => ['required', 'integer'], 'pin' => ['required', 'digits_between:4,6']]);
        $user = User::query()->where('tenant_id', $device->tenant_id)->whereIn('role', ['waiter', 'kitchen'])->whereNotNull('pin_hash')->find($data['user_id']);
        $tenant = Tenant::query()->find($device->tenant_id);

        $key = $this->lockKey((int) $data['user_id']);
        if ((int) Cache::get($key, 0) >= self::MAX_WRONG) {
            throw ValidationException::withMessages(['pin' => ['Too many wrong PINs. Ask the owner to set a new PIN.']]);
        }
        if (! $user || ! Hash::check($data['pin'], (string) $user->pin_hash)) {
            // Only this restaurant's staff are counted, so one restaurant's device cannot lock another's.
            // The count stays until the owner sets a new PIN.
            if ($user) {
                Cache::forever($key, (int) Cache::get($key, 0) + 1);
            }
            throw ValidationException::withMessages(['pin' => ['Wrong PIN.']]);
        }
        if (! $tenant || $tenant->status !== 'active') {
            throw ValidationException::withMessages(['pin' => ['This restaurant has been suspended by DineFlow. Please contact DineFlow support.']]);
        }
        Cache::forget($key);
        $device->update(['last_used_at' => now()]);

        return response()->json([
            'token' => $user->createToken(self::tokenName($device->id), ['*'], now()->addHours(self::SESSION_HOURS))->plainTextToken,
            'user' => ['id' => $user->id, 'name' => $user->name, 'email' => $user->email, 'role' => $user->role],
            'restaurant' => ['id' => $tenant->public_id, 'name' => $tenant->name, 'slug' => $tenant->slug, 'currency' => $tenant->currency, 'timezone' => $tenant->timezone, 'locale' => $tenant->locale],
        ]);
    }

    private function device(Request $request): StaffDevice
    {
        $secret = (string) $request->header('X-Device-Token');
        $device = $secret === '' ? null : StaffDevice::query()->withoutGlobalScope('tenant')
            ->where('token_hash', hash('sha256', $secret))->whereNull('revoked_at')->first();
        if ($device === null) {
            abort(401, 'This device is not enrolled.');
        }

        return $device;
    }

    /** @return array<string, mixed> */
    private function restaurant(StaffDevice $device): array
    {
        $tenant = Tenant::query()->find($device->tenant_id);

        return ['name' => $tenant?->name, 'slug' => $tenant?->slug];
    }

    /** @return array<string, mixed> */
    private function payload(StaffDevice $d): array
    {
        return [
            'id' => $d->id, 'name' => $d->name, 'enrolled' => $d->enrolled_at !== null,
            'last_used_at' => $d->last_used_at?->toIso8601String(), 'code_expires_at' => $d->enrolled_at ? null : $d->code_expires_at->toIso8601String(),
        ];
    }

    private static function tokenName(int $deviceId): string
    {
        return "staff-pin:{$deviceId}";
    }

    private function lockKey(int $userId): string
    {
        return "staff-pin-wrong:{$userId}";
    }
}
