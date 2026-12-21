<?php

namespace App\Modules\Platform\Http;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Platform\Audit;
use App\Modules\Platform\Models\PlatformRole;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Hash;
use Illuminate\Validation\ValidationException;

/**
 * Sign-in for DineFlow's own staff. Separate from the restaurant sign-in: a restaurant account
 * is turned away here with the same message as a wrong password, and the token issued here is
 * marked for the platform, short-lived, and useless on any restaurant route.
 */
class PlatformAuthController extends Controller
{
    private const HOURS = 12;

    public function login(Request $request): JsonResponse
    {
        $data = $request->validate(['email' => ['required', 'email'], 'password' => ['required', 'string']]);
        $user = User::query()->where('email', $data['email'])->first();
        $admin = $user !== null && $user->tenant_id === null && $user->role === 'platform_admin' && $user->platform_disabled_at === null;

        if (! $admin || ! Hash::check($data['password'], $user->password)) {
            if ($admin) {
                Audit::record($request, 'login_failed', null, [], $user);
            }
            throw ValidationException::withMessages(['email' => ['Invalid credentials.']]);
        }

        $expires = now()->addHours(self::HOURS);
        Audit::record($request, 'login', null, [], $user);

        return response()->json([
            'token' => $user->createToken('platform', ['platform'], $expires)->plainTextToken,
            'expires_at' => $expires->toIso8601String(),
            'user' => ['name' => $user->name, 'email' => $user->email],
        ]);
    }

    public function me(Request $request): JsonResponse
    {
        $user = $request->user();

        $role = $user->platform_role_id ? PlatformRole::query()->find($user->platform_role_id) : null;

        return response()->json(['user' => [
            'name' => $user->name, 'email' => $user->email,
            'role' => $role?->name, 'permissions' => $role?->effective() ?? [],
        ]]);
    }

    public function logout(Request $request): JsonResponse
    {
        $request->user()->currentAccessToken()->delete();

        return response()->json(['message' => 'Logged out.']);
    }
}
