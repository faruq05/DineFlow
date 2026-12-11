<?php

use App\Modules\Tenancy\Models\Tenant;
use App\Support\Tenancy\BelongsToTenant;
use App\Support\Tenancy\TenantContext;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Facades\Schema;

class ScopedThing extends Model
{
    use BelongsToTenant;

    protected $table = 'scoped_things';

    protected $guarded = [];
}

beforeEach(function () {
    Schema::create('scoped_things', function ($t) {
        $t->id();
        $t->foreignId('tenant_id')->constrained();
        $t->string('name');
        $t->timestamps();
    });
    $this->ctx = app(TenantContext::class);
    $this->a = Tenant::factory()->create();
    $this->b = Tenant::factory()->create();
});

it('fills tenant_id from context, ignoring client input', function () {
    $this->ctx->set($this->a);
    $thing = ScopedThing::create(['name' => 'x', 'tenant_id' => $this->b->id]);
    expect($thing->tenant_id)->toBe($this->a->id);
});

it('hides other tenants rows', function () {
    $this->ctx->runAs($this->a, fn () => ScopedThing::create(['name' => 'A item']));
    $this->ctx->runAs($this->b, fn () => ScopedThing::create(['name' => 'B item']));

    $this->ctx->set($this->b);
    expect(ScopedThing::pluck('name')->all())->toBe(['B item']);
});

it('fails closed with no tenant in context', function () {
    $this->ctx->runAs($this->a, fn () => ScopedThing::create(['name' => 'A item']));
    expect(ScopedThing::count())->toBe(0)
        ->and(fn () => ScopedThing::create(['name' => 'y']))->toThrow(RuntimeException::class);
});
