<?php

use App\Modules\Marketing\FollowUp;
use App\Modules\Tenancy\Models\Tenant;
use Illuminate\Foundation\Inspiring;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\Schedule;

Artisan::command('inspire', function () {
    $this->comment(Inspiring::quote());
})->purpose('Display an inspiring quote');

Artisan::command('dineflow:follow-ups', function (FollowUp $followUp) {
    $sent = 0;
    Tenant::query()->each(function (Tenant $tenant) use ($followUp, &$sent) {
        $sent += $followUp->run($tenant);
    });
    $this->info("Follow-up emails sent: $sent");
})->purpose('Email coupons to consenting guests whose last visit is old enough');

// Late morning in Bangladesh.
Schedule::command('dineflow:follow-ups')->dailyAt('05:00')->withoutOverlapping();
