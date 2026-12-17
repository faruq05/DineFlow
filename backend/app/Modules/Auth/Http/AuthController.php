<?php

namespace App\Modules\Auth\Http;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Auth\Requests\SignupRequest;
use App\Modules\Tenancy\Models\Tenant;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Validation\ValidationException;

class AuthController extends Controller
{
    /** Creates a restaurant (tenant) and its owner account in one transaction. */
    public function signup(SignupRequest $request): JsonResponse
    {
        $data = $request->validated();

        [$user, $token] = DB::transaction(function () use ($data) {
            $tenant = Tenant::create([
                'name' => $data['restaurant_name'],
                'slug' => Tenant::makeSlug($data['restaurant_name']),
                'currency' => strtoupper($data['currency'] ?? 'BDT'),
                'timezone' => $data['timezone'] ?? 'Asia/Dhaka',
                'locale' => $data['locale'] ?? 'en',
            ]);

            // tenant_id and role are not mass-assignable: set explicitly, never from client input.
            $user = new User([
                'name' => $data['name'],
                'email' => $data['email'],
                'password' => $data['password'],
            ]);
            $user->tenant_id = $tenant->id;
            $user->role = 'owner';
            $user->save();

            return [$user, $user->createToken('staff')->plainTextToken];
        });

        return response()->json([
            'token' => $token,
            'user' => $this->userPayload($user),
            'restaurant' => $this->tenantPayload($user->tenant),
        ], 201);
    }

    public function login(Request $request): JsonResponse
    {
        $data = $request->validate([
            'email' => ['required', 'email'],
            'password' => ['required', 'string'],
        ]);

        $user = User::where('email', $data['email'])->first();

        // Platform admins sign in to their own app, never to a restaurant's.
        if (! $user || $user->tenant_id === null || ! Hash::check($data['password'], $user->password)) {
            throw ValidationException::withMessages(['email' => ['Invalid credentials.']]);
        }
        /** @var Tenant $tenant */
        $tenant = $user->tenant;
        if ($tenant->status !== 'active') {
            throw ValidationException::withMessages(['email' => ['This restaurant has been suspended by DineFlow. Please contact DineFlow support.']]);
        }

        return response()->json([
            'token' => $user->createToken('staff')->plainTextToken,
            'user' => $this->userPayload($user),
            'restaurant' => $this->tenantPayload($tenant),
        ]);
    }

    public function logout(Request $request): JsonResponse
    {
        $request->user()->currentAccessToken()->delete();

        return response()->json(['message' => 'Logged out.']);
    }

    public function me(Request $request): JsonResponse
    {
        $user = $request->user();

        return response()->json([
            'user' => $this->userPayload($user),
            'restaurant' => $this->tenantPayload($user->tenant),
        ]);
    }

    public function restaurant(Request $request): JsonResponse
    {
        return response()->json(['restaurant' => $this->tenantPayload($request->user()->tenant)]);
    }

    /** @return array<string, mixed> */
    private function userPayload(User $user): array
    {
        return ['id' => $user->id, 'name' => $user->name, 'email' => $user->email, 'role' => $user->role];
    }

    /** @return array<string, mixed> */
    private function tenantPayload(?Tenant $tenant): ?array
    {
        if ($tenant === null) {
            return null;
        }

        return [
            'id' => $tenant->public_id,
            'name' => $tenant->name,
            'slug' => $tenant->slug,
            'currency' => $tenant->currency,
            'timezone' => $tenant->timezone,
            'locale' => $tenant->locale,
        ];
    }
}
