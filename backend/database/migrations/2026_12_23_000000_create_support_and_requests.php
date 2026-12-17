<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/** Support tickets and subscription requests between a restaurant and DineFlow, plus the notifications both sides read. */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('support_tickets', function (Blueprint $table) {
            $table->id();
            $table->char('public_id', 26)->unique();
            $table->string('number', 16)->unique();
            $table->foreignId('tenant_id')->constrained('tenants')->cascadeOnDelete();
            $table->foreignId('created_by')->nullable()->constrained('users')->nullOnDelete();
            $table->string('category', 12); // technical | billing | account | feature | other
            $table->string('subject', 160);
            $table->string('status', 20)->index(); // open | in_progress | waiting_restaurant | resolved | closed
            $table->string('priority', 8)->default('normal'); // low | normal | high | urgent, set by DineFlow
            $table->foreignId('assigned_to')->nullable()->constrained('users')->nullOnDelete(); // a platform admin
            $table->timestamp('last_activity_at')->index();
            $table->timestamp('closed_at')->nullable();
            $table->timestamps();
            $table->index('tenant_id');
        });

        // Append-only: the complete conversation. `internal` notes are DineFlow-only and never shown to the restaurant.
        Schema::create('support_messages', function (Blueprint $table) {
            $table->id();
            $table->foreignId('ticket_id')->constrained('support_tickets')->cascadeOnDelete();
            $table->foreignId('tenant_id')->constrained('tenants')->cascadeOnDelete();
            $table->string('author_side', 10); // restaurant | platform
            $table->string('author_name', 120);
            $table->text('body');
            $table->boolean('internal')->default(false);
            $table->timestamp('created_at')->useCurrent();
            $table->index('ticket_id');
            $table->index('tenant_id');
        });

        Schema::create('support_attachments', function (Blueprint $table) {
            $table->id();
            $table->foreignId('message_id')->constrained('support_messages')->cascadeOnDelete();
            $table->foreignId('tenant_id')->constrained('tenants')->cascadeOnDelete();
            $table->string('path', 255); // private disk; never a public URL
            $table->string('name', 160);
            $table->string('mime', 80);
            $table->unsignedInteger('size');
            $table->char('sha256', 64);
            $table->timestamp('created_at')->useCurrent();
            $table->index('message_id');
            $table->index('tenant_id');
        });

        Schema::create('subscription_requests', function (Blueprint $table) {
            $table->id();
            $table->char('public_id', 26)->unique();
            $table->string('number', 16)->unique();
            $table->foreignId('tenant_id')->constrained('tenants')->cascadeOnDelete();
            $table->foreignId('requested_by')->nullable()->constrained('users')->nullOnDelete();
            $table->string('type', 10); // renewal | upgrade | downgrade | custom
            $table->foreignId('plan_id')->nullable()->constrained('platform_plans')->nullOnDelete();
            $table->string('plan_name', 80)->nullable(); // snapshot
            $table->string('interval', 8)->nullable();
            $table->text('details')->nullable(); // the restaurant's words, required for a custom plan
            $table->string('status', 20)->index(); // pending | clarification | awaiting_payment | payment_confirmed | completed | rejected | withdrawn
            $table->foreignId('invoice_id')->nullable()->constrained('platform_invoices')->nullOnDelete();
            $table->unsignedBigInteger('approved_price_minor')->nullable(); // what each period will be charged once processed
            $table->string('decided_by', 120)->nullable();
            $table->timestamp('decided_at')->nullable();
            $table->string('decision_note', 300)->nullable();
            $table->timestamp('processed_at')->nullable();
            $table->timestamps();
            $table->index('tenant_id');
        });
        // A restaurant has at most one open request at a time.
        DB::statement("create unique index subscription_requests_one_open on subscription_requests (tenant_id) where status in ('pending','clarification','awaiting_payment','payment_confirmed')");

        Schema::create('subscription_request_events', function (Blueprint $table) {
            $table->id();
            $table->foreignId('request_id')->constrained('subscription_requests')->cascadeOnDelete();
            $table->foreignId('tenant_id')->constrained('tenants')->cascadeOnDelete();
            $table->string('side', 10); // restaurant | platform | system
            $table->string('actor', 120);
            $table->string('type', 24);
            $table->text('body')->nullable();
            $table->timestamp('created_at')->useCurrent();
            $table->index('request_id');
            $table->index('tenant_id');
        });

        // One store for both sides. `permission` limits which platform staff see a platform notification.
        Schema::create('notifications', function (Blueprint $table) {
            $table->id();
            $table->string('audience', 10); // platform | restaurant
            $table->foreignId('tenant_id')->nullable()->constrained('tenants')->cascadeOnDelete(); // the restaurant it is for, or about
            $table->string('permission', 40)->nullable();
            $table->string('kind', 32);
            $table->string('title', 160);
            $table->string('link', 160)->nullable();
            $table->timestamp('read_at')->nullable(); // restaurant side
            $table->timestamp('created_at')->useCurrent()->index();
            $table->index(['audience', 'tenant_id']);
        });

        Schema::create('platform_notification_reads', function (Blueprint $table) {
            $table->foreignId('notification_id')->constrained('notifications')->cascadeOnDelete();
            $table->foreignId('user_id')->constrained('users')->cascadeOnDelete();
            $table->timestamp('read_at')->useCurrent();
            $table->primary(['notification_id', 'user_id']);
        });
    }

    public function down(): void
    {
        foreach (['platform_notification_reads', 'notifications', 'subscription_request_events', 'subscription_requests', 'support_attachments', 'support_messages', 'support_tickets'] as $t) {
            Schema::dropIfExists($t);
        }
    }
};
