<?php

namespace App\Modules\Platform;

use App\Models\User;
use App\Modules\Platform\Models\PlatformRole;

/** Every permission a DineFlow staff role can hold, grouped for the role editor. Checked on the server for each route. */
class Permissions
{
    /** @return array<string, array<string, string>> group => [permission => label] */
    public static function catalog(): array
    {
        return [
            'Overview' => ['overview.view' => 'View the overview'],
            'Restaurants' => ['restaurants.view' => 'View restaurants', 'restaurants.manage' => 'Add, edit, suspend and activate restaurants'],
            'Plans and subscriptions' => ['plans.view' => 'View plans and subscriptions', 'plans.manage' => 'Manage plans and subscriptions'],
            'Support' => [
                'support.view' => 'View support tickets', 'support.manage' => 'Reply to and manage support tickets',
                'requests.view' => 'View subscription requests', 'requests.manage' => 'Approve, reject and process subscription requests',
            ],
            'Payments' => ['payments.view' => 'View invoices and payments', 'payments.record' => 'Issue invoices and record payments', 'payments.refund' => 'Refund payments'],
            'Finance' => ['finance.view' => 'View revenue, expenses and accounts', 'finance.manage' => 'Record revenue, expenses and transfers', 'reports.view' => 'View profit and loss and reports'],
            'Shareholders' => ['shareholders.view' => 'View shareholders and commissions', 'shareholders.manage' => 'Manage shareholders, commissions and distributions'],
            'Platform' => ['usage.view' => 'View usage and platform costs', 'ai.manage' => 'Manage AI models, keys and instructions', 'messaging.view' => 'View messages', 'messaging.send' => 'Send SMS, WhatsApp and email messages', 'monitoring.view' => 'View system health and errors', 'settings.manage' => 'Manage platform settings and credentials', 'audit.view' => 'View the activity log', 'admins.manage' => 'Manage staff and roles'],
        ];
    }

    /** @return list<string> */
    public static function all(): array
    {
        return array_merge(...array_map('array_keys', array_values(self::catalog())));
    }

    /** Whether a signed-in platform admin holds one permission. Disabled or role-less accounts hold none. */
    public static function userHas(?User $user, string $permission): bool
    {
        if ($user === null || $user->platform_disabled_at !== null || $user->platform_role_id === null) {
            return false;
        }
        $role = PlatformRole::query()->find($user->platform_role_id);

        return $role !== null && in_array($permission, $role->effective(), true);
    }
}
