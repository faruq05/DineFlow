<?php

namespace App\Modules\Marketing\Http;

use App\Http\Controllers\Controller;
use App\Modules\Marketing\Models\GuestContact;
use Illuminate\Http\Response;

/**
 * The "stop these emails" link. Opening it only shows a button, so mail scanners
 * that follow links cannot unsubscribe anyone. The random token is the permission.
 */
class UnsubscribeController extends Controller
{
    public function show(string $unsubscribe): Response
    {
        $this->contact($unsubscribe);

        return $this->page('Stop offer emails?', '<form method="post"><button type="submit">Yes, stop them</button></form>');
    }

    public function stop(string $unsubscribe): Response
    {
        $this->contact($unsubscribe)->forceFill(['consent_at' => null])->save();

        return $this->page('Done', '<p>You will not get any more offer emails.</p>');
    }

    private function contact(string $token): GuestContact
    {
        return GuestContact::query()->withoutGlobalScope('tenant')->where('unsubscribe_token', $token)->firstOrFail();
    }

    private function page(string $title, string $body): Response
    {
        return response("<!doctype html><meta charset=\"utf-8\"><meta name=\"viewport\" content=\"width=device-width\"><title>$title</title>"
            ."<body style=\"font-family:sans-serif;max-width:28rem;margin:3rem auto;padding:0 1rem\"><h1>$title</h1>$body");
    }
}
