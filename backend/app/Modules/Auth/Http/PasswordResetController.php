<?php

namespace App\Modules\Auth\Http;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Support\Mail\EmailProvider;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Password;
use Illuminate\Validation\Rules\Password as PasswordRule;
use Illuminate\Validation\ValidationException;

use function Illuminate\Support\defer;

/**
 * Laravel's password broker does the token work: only a hash is stored, a link works once,
 * expires after 60 minutes, and one account gets at most one email a minute.
 */
class PasswordResetController extends Controller
{
    /** Always answers the same, so nobody can use this to find out which emails have accounts. */
    public function forgot(Request $request, EmailProvider $email): JsonResponse
    {
        $data = $request->validate(['email' => ['required', 'email', 'max:190']]);

        // Sent after the response, so the time taken does not give an account away either.
        defer(function () use ($data, $email) {
            Password::sendResetLink($data, function (User $user, string $token) use ($email) {
                // After "#" the token stays in the browser: it never reaches a server log.
                $link = rtrim((string) config('dineflow.dashboard_url'), '/').'/reset-password#'.http_build_query(['token' => $token, 'email' => $user->email]);
                $email->send($user->email, 'Reset your DineFlow password', "Someone asked to reset the password for this account.\n\nChoose a new password here (the link works once, for 60 minutes):\n$link\n\nIf that was not you, ignore this email. Your password stays as it is.\n");
            });
        });

        return response()->json(['message' => 'If that email has an account, a reset link is on its way.']);
    }

    public function reset(Request $request): JsonResponse
    {
        $data = $request->validate([
            'email' => ['required', 'email', 'max:190'],
            'token' => ['required', 'string', 'max:200'],
            'password' => ['required', 'string', PasswordRule::min(8)],
        ]);

        $status = Password::reset($data, function (User $user, string $password) {
            $user->password = $password; // hashed by the model cast
            $user->save();
            $user->tokens()->delete(); // signs out every device
        });

        if ($status !== Password::PASSWORD_RESET) {
            throw ValidationException::withMessages(['token' => ['This reset link is invalid or has expired.']]);
        }

        return response()->json(['message' => 'Password changed. Please sign in.']);
    }
}
