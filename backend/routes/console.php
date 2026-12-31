<?php

use App\Modules\Marketing\FollowUp;
use App\Modules\Platform\Monitoring;
use App\Modules\Platform\PlatformSettings;
use App\Modules\PlatformFinance\Billing;
use App\Modules\PlatformFinance\Books;
use App\Modules\Tenancy\Models\Tenant;
use Illuminate\Foundation\Inspiring;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\DB;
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

// AI waiter chats are deleted after config('ai.retention_days'). Memory and messages go with them.
Artisan::command('dineflow:assistant-purge', function () {
    $deleted = DB::table('assistant_conversations')->where('last_active_at', '<', now()->subDays((int) config('ai.retention_days')))->delete();
    $this->info("Old AI waiter chats deleted: $deleted");
})->purpose('Delete AI waiter chats past the retention period');

Schedule::command('dineflow:assistant-purge')->dailyAt('21:00')->withoutOverlapping();

// Expired sign-in tokens are only dead rows.
Schedule::command('sanctum:prune-expired --hours=24')->dailyAt('21:30')->withoutOverlapping();

// Late morning in Bangladesh.
Schedule::command('dineflow:follow-ups')->dailyAt('05:00')->withoutOverlapping();

// Bills subscriptions whose period ended, ends the ones set to cancel, and marks overdue ones past due.
Artisan::command('dineflow:billing-cycle', function (Billing $billing) {
    $r = $billing->runCycle();
    $this->info("Renewed: {$r['renewed']}, ended: {$r['ended']}, newly past due: {$r['past_due']}");
})->purpose('Run the daily subscription billing cycle');

Schedule::command('dineflow:billing-cycle')->dailyAt('18:00')->withoutOverlapping();

// Creates the unpaid expense entries that recurring costs (hosting, salaries, domains) have come due for.
Artisan::command('dineflow:recurring-expenses', function (Books $books) {
    $this->info('Expense entries created: '.$books->generateRecurring());
})->purpose('Create the recurring expense entries that are due');

Schedule::command('dineflow:recurring-expenses')->dailyAt('18:10')->withoutOverlapping();

// Proof that the scheduler is running, read by the platform's monitoring page.
Schedule::call(fn () => PlatformSettings::set(Monitoring::HEARTBEAT, now()->toIso8601String(), 'scheduler'))->everyMinute()->name('dineflow:heartbeat');
