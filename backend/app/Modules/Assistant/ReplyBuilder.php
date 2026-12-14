<?php

namespace App\Modules\Assistant;

use Closure;

/**
 * Builds the reply the guest sees, sentence by sentence, so a streamed reply and a whole one pass the
 * same checks. Only finished, checked sentences leave here. Anything about the cart is said by the
 * server: once a tool changed it, or left a change waiting, that sentence goes first.
 */
final class ReplyBuilder
{
    private string $buffer = '';

    private string $raw = '';

    /** @var list<string> */
    private array $shown = [];

    /** @var list<string> */
    private array $removed = [];

    /** How many finished cart changes have been said. */
    private int $announced = 0;

    private bool $waiting = false;

    /**
     * @param  Closure(): array{done: list<string>, waiting: ?string, ask: list<string>}  $cart  what the tools did to the cart so far
     * @param  Closure(): list<int>  $amounts  every price a reply may state
     * @param  list<array<string, mixed>>  $dishes
     * @param  (Closure(string): void)|null  $emit
     */
    public function __construct(
        private Closure $cart,
        private Closure $amounts,
        private array $dishes,
        private string $language,
        private int $quickMinutes,
        private ?Closure $emit = null,
        private string $announcements = '',
    ) {}

    public function push(string $delta): void
    {
        $this->raw .= $delta;
        $this->buffer .= $delta;
        // A sentence is finished when its end mark is followed by space, so "320.00" is not split.
        while (preg_match('/^(.*?(?:[.!?।](?=\s)|\n))\s*/su', $this->buffer, $m) === 1) {
            $this->buffer = substr($this->buffer, strlen($m[0]));
            $this->take(trim($m[1]));
        }
    }

    /** @return array{text: string, removed: list<string>} */
    public function finish(): array
    {
        foreach (ReplyGuard::sentences($this->buffer) as $sentence) {
            $this->take($sentence);
        }
        $this->buffer = '';
        $this->announce();
        if ($this->shown === []) {
            $this->say($this->removed === [] ? Replies::get('empty', $this->language) : ReplyGuard::fallback($this->removed[0], $this->language));
        }

        return ['text' => implode(' ', $this->shown), 'removed' => array_values(array_unique($this->removed))];
    }

    /** Puts the server's own sentence about the cart into the reply, once per change. */
    public function announce(): void
    {
        if ($this->waiting) {
            return;
        }
        $state = ($this->cart)();
        $new = array_slice($state['done'], $this->announced);
        if ($new !== []) {
            $this->announced = count($state['done']);
            $this->say(Replies::get('done', $this->language, implode('; ', $new)));
        }
        if ($state['waiting'] !== null) {
            $this->waiting = true;
            $this->say(Replies::get('confirm', $this->language, $state['waiting']));
        } elseif ($state['ask'] !== []) {
            $this->waiting = true;
            $this->say(Replies::get('which', $this->language, implode(', ', $state['ask'])));
        }
    }

    private function take(string $sentence): void
    {
        // The chat shows plain text: some models bold names with asterisks.
        $sentence = str_replace('**', '', $sentence);
        if ($sentence === '') {
            return;
        }
        $this->announce();
        // While a change waits for the guest, only the server's question is shown.
        if ($this->waiting) {
            return;
        }
        $why = ReplyGuard::fault($sentence, ($this->amounts)(), $this->dishes, DishMentions::in($this->raw, $this->dishes), $this->quickMinutes, $this->announcements);
        if ($why === null) {
            $this->say($sentence);
        } else {
            $this->removed[] = $why;
        }
    }

    private function say(string $sentence): void
    {
        if ($this->emit !== null) {
            ($this->emit)(($this->shown === [] ? '' : ' ').$sentence);
        }
        $this->shown[] = $sentence;
    }
}
