<?php

namespace App\Support\Money;

use InvalidArgumentException;
use JsonSerializable;

/** Immutable money in integer minor units (e.g. poisha for BDT). Never use floats for money. */
final class Money implements JsonSerializable
{
    public function __construct(public readonly int $amount, public readonly string $currency)
    {
        if (! preg_match('/^[A-Z]{3}$/', $currency)) {
            throw new InvalidArgumentException("Invalid currency [$currency].");
        }
    }

    public static function of(int $amount, string $currency): self
    {
        return new self($amount, $currency);
    }

    public static function zero(string $currency): self
    {
        return new self(0, $currency);
    }

    public function add(self $other): self
    {
        $this->assertSame($other);

        return new self($this->amount + $other->amount, $this->currency);
    }

    public function subtract(self $other): self
    {
        $this->assertSame($other);

        return new self($this->amount - $other->amount, $this->currency);
    }

    public function multiply(int $qty): self
    {
        return new self($this->amount * $qty, $this->currency);
    }

    /** Percentage in basis points (1500 = 15%), rounded half up to the minor unit. */
    public function percent(int $basisPoints): self
    {
        return new self(intdiv($this->amount * $basisPoints + 5000, 10000), $this->currency);
    }

    public function equals(self $other): bool
    {
        return $this->currency === $other->currency && $this->amount === $other->amount;
    }

    public function jsonSerialize(): array
    {
        return ['amount' => $this->amount, 'currency' => $this->currency];
    }

    private function assertSame(self $other): void
    {
        if ($other->currency !== $this->currency) {
            throw new InvalidArgumentException('Currency mismatch.');
        }
    }
}
