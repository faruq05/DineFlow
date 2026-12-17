<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/** DineFlow's own books: categories, other income, expenses (one-off and recurring) and account transfers. Platform data only. */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('finance_categories', function (Blueprint $table) {
            $table->id();
            $table->string('type', 8); // revenue | expense
            $table->string('kind', 10)->nullable(); // expenses only: direct (cost of service) | operating
            $table->string('key', 40)->nullable(); // set for built-in categories the code relies on
            $table->string('name', 80);
            $table->boolean('is_active')->default(true);
            $table->unsignedSmallInteger('sort')->default(0);
            $table->timestamps();
            $table->unique(['type', 'name']);
        });

        $rows = [
            ['revenue', null, 'subscriptions', 'Subscriptions'], ['revenue', null, 'setup', 'Setup and onboarding fees'], ['revenue', null, 'addon', 'Additional features'],
            ['revenue', null, 'usage', 'Usage-based charges'], ['revenue', null, 'other', 'Other income'],
            ['expense', 'direct', 'hosting', 'Hosting and infrastructure'], ['expense', 'direct', 'ai', 'AI API usage'], ['expense', 'direct', 'messaging', 'SMS and WhatsApp'],
            ['expense', 'operating', 'salaries', 'Employee salaries'], ['expense', 'operating', 'software', 'Software and domains'], ['expense', 'operating', 'marketing', 'Marketing'],
            ['expense', 'operating', 'office', 'Office and operational expenses'], ['expense', 'operating', 'other', 'Other expenses'],
        ];
        foreach ($rows as $i => [$type, $kind, $key, $name]) {
            DB::table('finance_categories')->insert(['type' => $type, 'kind' => $kind, 'key' => $key, 'name' => $name, 'sort' => $i, 'created_at' => now(), 'updated_at' => now()]);
        }

        // Income that is not an invoice (invoiced revenue is read from invoices and must never be typed in again).
        Schema::create('platform_incomes', function (Blueprint $table) {
            $table->id();
            $table->foreignId('category_id')->constrained('finance_categories')->restrictOnDelete();
            $table->foreignId('account_id')->constrained('platform_accounts')->restrictOnDelete();
            $table->string('description', 160);
            $table->unsignedBigInteger('amount_minor');
            $table->char('currency', 3);
            $table->date('received_on')->index();
            $table->string('status', 8)->default('posted'); // posted | void
            $table->string('void_reason', 200)->nullable();
            $table->string('created_by', 120)->nullable();
            $table->timestamps();
        });

        Schema::create('platform_recurring_expenses', function (Blueprint $table) {
            $table->id();
            $table->foreignId('category_id')->constrained('finance_categories')->restrictOnDelete();
            $table->foreignId('account_id')->nullable()->constrained('platform_accounts')->nullOnDelete();
            $table->string('vendor', 120)->nullable();
            $table->string('description', 160);
            $table->unsignedBigInteger('amount_minor');
            $table->string('interval', 8); // month | quarter | year
            $table->date('next_due_on')->index();
            $table->boolean('is_active')->default(true);
            $table->string('created_by', 120)->nullable();
            $table->timestamps();
        });

        Schema::create('platform_expenses', function (Blueprint $table) {
            $table->id();
            $table->foreignId('category_id')->constrained('finance_categories')->restrictOnDelete();
            $table->foreignId('account_id')->nullable()->constrained('platform_accounts')->restrictOnDelete(); // set when paid
            $table->foreignId('recurring_id')->nullable()->constrained('platform_recurring_expenses')->nullOnDelete();
            $table->string('vendor', 120)->nullable();
            $table->string('description', 160);
            $table->unsignedBigInteger('amount_minor');
            $table->char('currency', 3);
            $table->date('incurred_on')->index(); // when the cost arose (accrual)
            $table->string('status', 8)->index(); // unpaid | paid | void
            $table->date('paid_on')->nullable()->index(); // when cash left the account
            $table->string('reference', 120)->nullable();
            $table->string('attachment_path', 255)->nullable();
            $table->string('attachment_name', 160)->nullable();
            $table->string('void_reason', 200)->nullable();
            $table->string('created_by', 120)->nullable();
            $table->timestamps();
        });
        // A recurring expense creates each due date once, however often the job runs.
        DB::statement('create unique index platform_expenses_one_per_due on platform_expenses (recurring_id, incurred_on) where recurring_id is not null');

        // Money moved between the company's own accounts. Never revenue, never an expense.
        Schema::create('platform_transfers', function (Blueprint $table) {
            $table->id();
            $table->foreignId('from_account_id')->constrained('platform_accounts')->restrictOnDelete();
            $table->foreignId('to_account_id')->constrained('platform_accounts')->restrictOnDelete();
            $table->unsignedBigInteger('amount_minor');
            $table->char('currency', 3);
            $table->date('transferred_on')->index();
            $table->string('note', 200)->nullable();
            $table->string('created_by', 120)->nullable();
            $table->timestamp('created_at')->useCurrent();
        });
    }

    public function down(): void
    {
        foreach (['platform_transfers', 'platform_expenses', 'platform_recurring_expenses', 'platform_incomes', 'finance_categories'] as $t) {
            Schema::dropIfExists($t);
        }
    }
};
