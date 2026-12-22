<?php

namespace App\Modules\Platform\Messaging;

use App\Modules\Platform\CredentialSlots;
use App\Modules\Platform\PlatformSettings;
use App\Support\Sms\HttpSmsProvider;
use App\Support\WhatsApp\CloudApiWhatsAppProvider;
use App\Support\WhatsApp\MockWhatsAppProvider;
use App\Support\WhatsApp\WhatsAppProvider;
use Illuminate\Contracts\Encryption\DecryptException;

/** Builds the real adapters from the saved settings and credential slots. */
class Providers
{
    public static function smsGateway(): HttpSmsProvider
    {
        return new HttpSmsProvider([
            'url' => self::secret('sms', 'api_url'), 'api_key' => self::secret('sms', 'api_key'), 'sender_id' => self::secret('sms', 'sender_id'),
            'format' => PlatformSettings::get('sms_format'),
            'fields' => [
                'key' => PlatformSettings::get('sms_field_key'), 'sender' => PlatformSettings::get('sms_field_sender'),
                'to' => PlatformSettings::get('sms_field_to'), 'message' => PlatformSettings::get('sms_field_message'),
            ],
            'success_text' => PlatformSettings::get('sms_success_text'),
        ]);
    }

    public static function smsReady(): bool
    {
        return self::secret('sms', 'api_url') !== null && self::secret('sms', 'api_key') !== null;
    }

    public static function whatsapp(): WhatsAppProvider
    {
        if (PlatformSettings::get('whatsapp_provider') !== 'cloud_api' || ! self::whatsappReady()) {
            return new MockWhatsAppProvider;
        }

        return new CloudApiWhatsAppProvider(
            (string) self::secret('whatsapp', 'access_token'), (string) self::secret('whatsapp', 'phone_number_id'),
            self::secret('whatsapp', 'business_account_id'), (string) config('dineflow.whatsapp_graph_version'),
        );
    }

    public static function whatsappReady(): bool
    {
        return self::secret('whatsapp', 'access_token') !== null && self::secret('whatsapp', 'phone_number_id') !== null;
    }

    public static function secret(string $provider, string $name): ?string
    {
        try {
            return CredentialSlots::value($provider, $name);
        } catch (DecryptException) {
            return null; // saved under an older key: it has to be entered again
        }
    }
}
