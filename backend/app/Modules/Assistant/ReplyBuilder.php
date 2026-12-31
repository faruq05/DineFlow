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
        private ?string $message = null,
    ) {}

    public function push(string $delta): void
    {
        $this->raw .= $delta;
        // "1. " would read as the end of a sentence, so numbered lists become bulleted ones first.
        $this->buffer = preg_replace('/(^|\n)[ \t]*\d{1,2}[.)][ \t]+/u', '$1- ', $this->buffer.$delta) ?? $this->buffer.$delta;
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
            // A removed boast about a dish that is named still leaves the dish: its card does the recommending.
            $named = DishMentions::in($this->raw, $this->dishes) !== [] && in_array($this->removed[0] ?? '', ['promotion', 'popularity', 'recommendation', 'superlative'], true);
            $this->say($named ? Replies::get('menu_options', $this->language) : ($this->removed === [] ? Replies::get('empty', $this->language) : ReplyGuard::fallback($this->removed[0], $this->language, $this->message)));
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

    private bool $listed = false;

    /**
     * Some models answer a request for ideas with a bullet list of "Dish – description". The guest sees
     * a card for each dish, so the descriptions are dropped and the dishes are named in a sentence.
     */
    private function tidyList(string $sentence): string
    {
        if (preg_match('/^\s*[-•*]\s*([^–—:\n]{2,60}?)(?:\s+[–—-]|\s*:)\s+\S/u', $sentence, $m) !== 1) {
            return $sentence;
        }
        $name = trim($m[1]);
        $intro = $this->listed ? '' : 'You might like: ';
        $this->listed = true;

        return $intro.$name.'.';
    }

    private function take(string $sentence): void
    {
        $sentence = self::plain($this->tidyList($sentence));
        if ($sentence === '') {
            return;
        }
        $this->announce();
        // While a question waits for the guest, only the server's is shown; and once the server has said
        // what changed, the model's own retelling of the cart is left out.
        if ($this->waiting || ($this->announced > 0 && preg_match('/^(your cart|apnar cart|আপনার কার্ট)/iu', $sentence) === 1)) {
            return;
        }
        $why = ReplyGuard::fault($sentence, ($this->amounts)(), $this->dishes, DishMentions::in($this->raw, $this->dishes), $this->quickMinutes, $this->announcements);
        if ($why === null) {
            $this->say($sentence);
        } else {
            $this->removed[] = $why;
        }
    }

    /** An earlier reply as running text, without list markers or markdown. */
    public static function flat(string $text): string
    {
        return implode(' ', array_filter(array_map(
            fn (string $line) => self::plain(preg_replace('/^\s*\d{1,2}[.)]\s+/u', '', $line) ?? $line),
            explode("\n", $text),
        )));
    }

    /** The chat shows plain text, but some models bold names or write them as links to the dish's code. */
    public static function plain(string $sentence): string
    {
        $sentence = preg_replace('/\[([^\]]*)\]\([^)]*\)/u', '$1', str_replace('**', '', $sentence)) ?? $sentence;
        // A list marker left over from a model that writes lists: it would be copied back from history.
        $sentence = preg_replace('/^\s*[-•*]\s+/u', '', $sentence) ?? $sentence;

        return trim(preg_replace('/\s*[(\[](dish|item)(_id)?\s*:\s*[A-Za-z0-9]+[)\]]/iu', '', $sentence) ?? $sentence);
    }

    private function say(string $sentence): void
    {
        if ($this->emit !== null) {
            ($this->emit)(($this->shown === [] ? '' : ' ').$sentence);
        }
        $this->shown[] = $sentence;
    }
}
