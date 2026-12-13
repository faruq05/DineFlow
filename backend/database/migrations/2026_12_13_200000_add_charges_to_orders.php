<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * Restaurants now set up their own charges, so an order keeps a list of charge lines.
 * The three old pairs of columns stay (filled for old orders, unused for new ones).
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('orders', function (Blueprint $t) {
            $t->json('charges')->nullable();
            foreach (['service_charge_minor', 'tax_minor'] as $column) {
                $t->unsignedBigInteger($column)->default(0)->change();
            }
            foreach (['service_charge_bps', 'tax_bps'] as $column) {
                $t->unsignedInteger($column)->default(0)->change();
            }
        });

        foreach (DB::table('orders')->orderBy('id')->lazy() as $order) {
            $lines = [];
            foreach ([
                ['Service charge', $order->service_charge_bps, $order->service_charge_minor],
                ['Supplementary duty', $order->duty_bps, $order->duty_minor],
                ['VAT', $order->tax_bps, $order->tax_minor],
            ] as [$name, $rate, $amount]) {
                if ($rate > 0 || $amount > 0) {
                    $lines[] = ['name' => $name, 'rate_bps' => (int) $rate, 'amount' => (int) $amount];
                }
            }
            DB::table('orders')->where('id', $order->id)->update(['charges' => json_encode($lines)]);
        }
    }

    public function down(): void
    {
        Schema::table('orders', fn (Blueprint $t) => $t->dropColumn('charges'));
    }
};
