<?php

namespace App\Modules\Ordering;

/** Order state is independent of payment state (rule 9). */
enum OrderStatus: string
{
    case New = 'New';
    case Accepted = 'Accepted';
    case Preparing = 'Preparing';
    case Ready = 'Ready';
    case Served = 'Served';
    case Completed = 'Completed';
    case Cancelled = 'Cancelled';

    /** @return list<self> */
    public function next(): array
    {
        return match ($this) {
            self::New => [self::Accepted, self::Cancelled],
            self::Accepted => [self::Preparing, self::Cancelled],
            self::Preparing => [self::Ready, self::Cancelled],
            self::Ready => [self::Served],
            self::Served => [self::Completed],
            self::Completed, self::Cancelled => [],
        };
    }

    /** Statuses the kitchen/floor still care about. @return list<string> */
    public static function active(): array
    {
        return [self::New->value, self::Accepted->value, self::Preparing->value, self::Ready->value, self::Served->value];
    }
}
