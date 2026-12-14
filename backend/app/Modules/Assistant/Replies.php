<?php

namespace App\Modules\Assistant;

/** Sentences the server writes itself about the cart, so they can never claim something that did not happen. */
final class Replies
{
    private const TEXT = [
        'confirm' => ['en' => 'Please confirm: :what. Tap Confirm or reply "yes".', 'bn' => 'অনুগ্রহ করে নিশ্চিত করুন: :what। Confirm চাপুন অথবা "হ্যাঁ" লিখুন।', 'banglish' => 'Please confirm korun: :what. Confirm chapun othoba "haa" likhun.'],
        'done' => ['en' => 'Done: :what. Your cart is updated.', 'bn' => 'হয়ে গেছে: :what। আপনার কার্ট আপডেট হয়েছে।', 'banglish' => 'Hoye geche: :what. Apnar cart update hoyeche.'],
        'cancelled' => ['en' => 'Okay, I have not changed your cart.', 'bn' => 'ঠিক আছে, আপনার কার্টে কোনো পরিবর্তন করিনি।', 'banglish' => 'Thik ache, apnar cart-e kono poriborton korini.'],
        'expired' => ['en' => 'That request has expired, so your cart is unchanged. Tell me again what you would like.', 'bn' => 'অনুরোধটির সময় শেষ, তাই কার্ট অপরিবর্তিত আছে। আবার বলুন কী নেবেন।', 'banglish' => 'Request-tar somoy sesh, tai cart agar motoi ache. Abar bolun ki niben.'],
        'failed' => ['en' => 'I could not change your cart: :what Your cart is unchanged.', 'bn' => 'কার্ট পরিবর্তন করা যায়নি: :what আপনার কার্ট অপরিবর্তিত আছে।', 'banglish' => 'Cart change kora jayni: :what Apnar cart agar motoi ache.'],
        'not_changed' => ['en' => 'I have not changed your cart. Tell me the dish and how many, and I will ask you to confirm.', 'bn' => 'আমি কার্টে কোনো পরিবর্তন করিনি। কোন খাবার, কয়টি চান বলুন, আমি নিশ্চিত করতে বলব।', 'banglish' => 'Ami cart-e kono change korini. Kon khabar, koyta chan bolun, ami confirm korte bolbo.'],
        'no_popularity' => ['en' => 'I do not have popularity or sales information for this menu.', 'bn' => 'এই মেনুর জনপ্রিয়তা বা বিক্রির কোনো তথ্য আমার কাছে নেই।', 'banglish' => 'Ei menu-r popularity ba sales-er kono totho amar kache nei.'],
        'empty' => ['en' => 'Sorry, I could not work that out. Could you say it another way?', 'bn' => 'দুঃখিত, বুঝতে পারিনি। একটু অন্যভাবে বলবেন?', 'banglish' => 'Sorry, bujhte parini. Ektu onno vabe bolben?'],
    ];

    public static function get(string $key, string $language, string $what = ''): string
    {
        return str_replace(':what', $what, self::TEXT[$key][$language] ?? self::TEXT[$key]['en']);
    }
}
