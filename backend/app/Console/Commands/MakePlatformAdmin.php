<?php

namespace App\Console\Commands;

use App\Models\User;
use Illuminate\Console\Command;
use Illuminate\Support\Str;

/** The only way to create a platform admin: run on the server. There is no web signup for it. */
class MakePlatformAdmin extends Command
{
    protected $signature = 'dineflow:make-admin {email} {--name=Platform Admin}';

    protected $description = 'Create a platform admin and print the password once';

    public function handle(): int
    {
        $email = (string) $this->argument('email');
        if (User::where('email', $email)->exists()) {
            $this->error('That email already has an account.');

            return self::FAILURE;
        }
        $password = Str::password(16);
        $user = new User(['name' => (string) $this->option('name'), 'email' => $email, 'password' => $password]);
        $user->tenant_id = null;
        $user->role = 'platform_admin';
        $user->save();
        $this->warn("Created {$email} with password: {$password} (shown once)");
        $this->line('Sign in at '.config('dineflow.platform_url'));

        return self::SUCCESS;
    }
}
