<?php

namespace App\Console\Commands;

use App\Models\User;
use App\Modules\Platform\Models\PlatformRole;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Str;

/**
 * The only way to create or reset a platform admin: run on the server. There is no web signup for it.
 * Use --reset to give an existing platform admin a new one-time password (their role and data stay).
 */
class MakePlatformAdmin extends Command
{
    protected $signature = 'dineflow:make-admin {email} {--name=Platform Admin} {--reset : Give an existing platform admin a new one-time password}';

    protected $description = 'Create a platform admin, or reset one with --reset, and print the password once';

    public function handle(): int
    {
        $email = (string) $this->argument('email');
        $existing = User::withoutGlobalScopes()->where('email', $email)->first();

        if ($this->option('reset')) {
            if (! $existing || $existing->tenant_id !== null || $existing->role !== 'platform_admin') {
                $this->error('No platform admin has that email. Nothing was changed.');

                return self::FAILURE;
            }
            $password = Str::password(16);
            $existing->password = $password; // the model's "hashed" cast hashes it on save
            $existing->platform_role_id ??= PlatformRole::superAdmin()->id; // an admin with no role gets Super admin back
            $existing->save();
            $existing->tokens()->delete();
            if (! Hash::check($password, $existing->fresh()->password)) {
                $this->error('The new password could not be verified. Nothing was printed; try again.');

                return self::FAILURE;
            }
            $this->warn("Reset {$email}. New one-time password: {$password} (shown once)");
            $this->line('Sign in at '.config('dineflow.platform_url'));

            return self::SUCCESS;
        }

        if ($existing) {
            $this->error('That email already has an account. Use --reset to give it a new password.');

            return self::FAILURE;
        }
        $password = Str::password(16);
        $user = new User(['name' => (string) $this->option('name'), 'email' => $email, 'password' => $password]);
        $user->tenant_id = null;
        $user->role = 'platform_admin';
        $user->platform_role_id = PlatformRole::superAdmin()->id; // the first admin of a platform owns it
        $user->save();
        $this->warn("Created {$email} with password: {$password} (shown once)");
        $this->line('Sign in at '.config('dineflow.platform_url'));

        return self::SUCCESS;
    }
}
