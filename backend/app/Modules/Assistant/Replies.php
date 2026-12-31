<?php

namespace App\Modules\Assistant;

/** Sentences the server writes itself about the cart, so they can never claim something that did not happen. */
final class Replies
{
    private const TEXT = [
        'confirm' => ['en' => 'Please confirm: :what. Tap Confirm or reply "yes".', 'bn' => 'অনুগ্রহ করে নিশ্চিত করুন: :what। Confirm চাপুন অথবা "হ্যাঁ" লিখুন।', 'banglish' => 'Please confirm korun: :what. Confirm chapun othoba "haa" likhun.'],
        'ask_staff' => ['en' => 'I cannot guarantee that for allergies. Please ask a member of staff.', 'bn' => 'অ্যালার্জির ব্যাপারে আমি নিশ্চয়তা দিতে পারি না। অনুগ্রহ করে কর্মীদের জিজ্ঞেস করুন।', 'banglish' => 'Allergy-r byapare ami guarantee dite pari na. Please staff-ke jigesh korun.'],
        'no_offers' => ['en' => 'I have no specials or offers recorded. Please ask a member of staff.', 'bn' => 'আমার কাছে কোনো বিশেষ পদ বা অফারের তথ্য নেই। অনুগ্রহ করে কর্মীদের জিজ্ঞেস করুন।', 'banglish' => 'Amar kache kono special ba offer-er tothyo nei. Please staff-ke jigesh korun.'],
        'not_recorded' => ['en' => 'The restaurant has not recorded that, so I cannot say. Please ask a member of staff.', 'bn' => 'রেস্তোরাঁ এই তথ্যটি লিখে রাখেনি, তাই আমি বলতে পারছি না। অনুগ্রহ করে কর্মীদের জিজ্ঞেস করুন।', 'banglish' => 'Restaurant ei tothyo likhe rakheni, tai ami bolte parchi na. Please staff-ke jigesh korun.'],
        'no_spice_level' => ['en' => 'The restaurant has not recorded how spicy :what is.', 'bn' => 'রেস্তোরাঁ :what কতটা ঝাল তা লিখে রাখেনি।', 'banglish' => 'Restaurant :what koto jhal ta likhe rakheni.'],
        'no_ingredients' => ['en' => 'The restaurant has not listed the ingredients of :what.', 'bn' => 'রেস্তোরাঁ :what-এর উপকরণের তালিকা দেয়নি।', 'banglish' => 'Restaurant :what-er ingredient list dey ni.'],
        'tagged_spicy' => ['en' => 'It is marked as spicy on the menu.', 'bn' => 'মেনুতে এটি ঝাল হিসেবে চিহ্নিত।', 'banglish' => 'Menu-te eta spicy hisebe mark kora.'],
        'menu_says' => ['en' => 'The menu describes it like this: :what', 'bn' => 'মেনুর বিবরণ: :what', 'banglish' => 'Menu-te eta niye lekha ache: :what'],
        'ask_the_staff' => ['en' => 'A member of staff can tell you more.', 'bn' => 'আরও জানতে কর্মীদের জিজ্ঞেস করুন।', 'banglish' => 'Aro jante staff-ke jigesh korun.'],
        'which' => ['en' => 'Which one would you like: :what?', 'bn' => 'কোনটি নেবেন: :what?', 'banglish' => 'Konta niben: :what?'],
        'spice_ask' => ['en' => 'The restaurant has not recorded how spicy its dishes are, so I cannot pick one by heat. How hot do you like it: mild, medium or hot?', 'bn' => 'রেস্তোরাঁ তাদের খাবারের ঝালের মাত্রা লিখে রাখেনি, তাই ঝাল দেখে বাছতে পারছি না। আপনি কতটা ঝাল পছন্দ করেন: কম, মাঝারি না বেশি?', 'banglish' => 'Restaurant khabar-er jhal-er matra likhe rakheni, tai jhal dekhe bachte parchi na. Apni kotota jhal pochhondo koren: kom, majhari na beshi?'],
        'done' => ['en' => 'Your cart is updated: :what.', 'bn' => 'আপনার কার্ট আপডেট হয়েছে (:what)।', 'banglish' => 'Apnar cart update hoyeche (:what).'],
        'cancelled' => ['en' => 'Okay, I have not changed your cart.', 'bn' => 'ঠিক আছে, আপনার কার্টে কোনো পরিবর্তন করিনি।', 'banglish' => 'Thik ache, apnar cart-e kono poriborton korini.'],
        'expired' => ['en' => 'That request has expired, so your cart is unchanged. Tell me again what you would like.', 'bn' => 'অনুরোধটির সময় শেষ, তাই কার্ট অপরিবর্তিত আছে। আবার বলুন কী নেবেন।', 'banglish' => 'Request-tar somoy sesh, tai cart agar motoi ache. Abar bolun ki niben.'],
        'failed' => ['en' => 'I could not change your cart: :what Your cart is unchanged.', 'bn' => 'কার্ট পরিবর্তন করা যায়নি: :what আপনার কার্ট অপরিবর্তিত আছে।', 'banglish' => 'Cart change kora jayni: :what Apnar cart agar motoi ache.'],
        'not_changed' => ['en' => 'I have not changed your cart. Tell me the dish and how many, and I will ask you to confirm.', 'bn' => 'আমি কার্টে কোনো পরিবর্তন করিনি। কোন খাবার, কয়টি চান বলুন, আমি নিশ্চিত করতে বলব।', 'banglish' => 'Ami cart-e kono change korini. Kon khabar, koyta chan bolun, ami confirm korte bolbo.'],
        'no_popularity' => ['en' => 'I do not have popularity or sales information for this menu.', 'bn' => 'এই মেনুর জনপ্রিয়তা বা বিক্রির কোনো তথ্য আমার কাছে নেই।', 'banglish' => 'Ei menu-r popularity ba sales-er kono totho amar kache nei.'],
        'menu_options' => ['en' => 'Here are some dishes from our menu that fit.', 'bn' => 'আমাদের মেনু থেকে কিছু পদ যা মানানসই হতে পারে।', 'banglish' => 'Amader menu theke kichu dish ja mane jete pare.'],
        'empty' => ['en' => 'Sorry, I could not work that out. Could you say it another way?', 'bn' => 'দুঃখিত, বুঝতে পারিনি। একটু অন্যভাবে বলবেন?', 'banglish' => 'Sorry, bujhte parini. Ektu onno vabe bolben?'],
    ];

    public static function get(string $key, string $language, string $what = ''): string
    {
        return str_replace(':what', $what, self::TEXT[$key][$language] ?? self::TEXT[$key]['en']);
    }
}
