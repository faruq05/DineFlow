<?php

namespace App\Modules\Billing;

use App\Modules\Tenancy\Models\Tenant;

/** The plain-text receipt a guest can ask to have emailed. Amounts come from the settled bill only. */
final class Receipt
{
    /**
     * @param  array{orders: iterable<int, array<string, mixed>>, totals: array<string, mixed>, due: int}  $bill
     * @return array{subject: string, text: string}
     */
    public static function build(Tenant $tenant, array $bill, string $table, string $when): array
    {
        $currency = (string) $tenant->currency;
        $money = fn (int $minor): string => $currency.' '.number_format($minor / 100, 2);
        $lines = [];

        foreach ($bill['orders'] as $order) {
            foreach ($order['items'] ?? [] as $item) {
                $lines[] = sprintf('%d x %s  %s', (int) $item['qty'], (string) $item['name'], $money((int) $item['unit_price'] * (int) $item['qty']));
            }
        }

        $totals = $bill['totals'];
        $body = [
            "Receipt from {$tenant->name}",
            "Table: {$table}",
            "Date: {$when}",
            '',
            ...$lines,
            '',
            'Subtotal: '.$money((int) $totals['subtotal']),
        ];
        if (! empty($totals['discount'])) {
            $body[] = 'Discount: -'.$money((int) $totals['discount']);
        }
        foreach ($totals['charges'] ?? [] as $charge) {
            $body[] = $charge['name'].': '.$money((int) $charge['amount']);
        }
        $body[] = 'Total paid: '.$money((int) $totals['total']);
        $body[] = '';
        $body[] = 'Thank you for dining with us.';

        return [
            'subject' => "Your receipt from {$tenant->name}",
            'text' => implode("\n", $body)."\n",
        ];
    }
}
