<?php

namespace Database\Seeders;

use Illuminate\Database\Seeder;

/**
 * All demo data in order: restaurants and staff, then six months of orders, then DineFlow's own books.
 * Everything is tagged or named "demo", so `php artisan dineflow:demo:remove --force` takes it all out again.
 * Development only. Refuses to run in production. Safe to run again: nothing is duplicated.
 */
class DemoDataSeeder extends Seeder
{
    public function run(): void
    {
        $this->call([DemoSeeder::class, DemoOperationsSeeder::class, DemoPlatformSeeder::class]);
    }
}
