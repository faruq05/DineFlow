<?php

namespace App\Support\Idempotency;

use Closure;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Http\Request;

/**
 * One place for the Idempotency-Key rules: a retried request returns the first result,
 * and a key reused for something else is refused.
 */
final class Idempotency
{
    public static function key(Request $request): string
    {
        $key = (string) $request->header('Idempotency-Key');
        abort_unless(preg_match('/\A[A-Za-z0-9_-]{8,100}\z/', $key) === 1, 422, 'Idempotency-Key header is required.');

        return $key;
    }

    /**
     * The record an earlier request with this key made, or null if the key is new.
     * Call it inside the transaction that holds the lock, or two requests can both see "new".
     *
     * @template TModel of Model
     *
     * @param  Builder<TModel>  $records  tenant-scoped query on a table with an `idempotency_key` column
     * @param  Closure(TModel): bool  $isSameRequest
     * @return TModel|null
     */
    public static function replay(Builder $records, string $key, Closure $isSameRequest, string $conflict = 'This key was already used.'): ?Model
    {
        $existing = $records->where('idempotency_key', $key)->first();
        abort_if($existing !== null && ! $isSameRequest($existing), 409, $conflict);

        return $existing;
    }
}
