<?php

use App\Http\Middleware\ResolveTableFromToken;
use App\Http\Middleware\ResolveTableGuest;
use App\Http\Middleware\SetTenantFromUser;
use App\Modules\Assistant\Http\AssistantController;
use App\Modules\Assistant\Http\ConfigController;
use App\Modules\Assistant\Http\ConversationController;
use App\Modules\Assistant\Http\PlaygroundController;
use App\Modules\Assistant\Http\UsageController;
use App\Modules\Auth\Http\AuthController;
use App\Modules\Auth\Http\PasswordResetController;
use App\Modules\Auth\Http\PinController;
use App\Modules\Billing\Http\BillController;
use App\Modules\Billing\Http\PaymentAccountController;
use App\Modules\Billing\Http\SslCommerzController;
use App\Modules\Marketing\Http\MarketingController;
use App\Modules\Marketing\Http\UnsubscribeController;
use App\Modules\Menu\Http\MenuController;
use App\Modules\Menu\Http\OfferController;
use App\Modules\Operations\Http\OperationsController;
use App\Modules\Operations\Http\ReportController;
use App\Modules\Ordering\Http\DinerController;
use App\Modules\Ordering\Http\GuestController;
use App\Modules\Ordering\Http\ReviewController;
use App\Modules\Ordering\Http\StaffOrderController;
use App\Modules\Ordering\Http\TableCartController;
use App\Modules\Platform\Http\AccessController;
use App\Modules\Platform\Http\ActivityController;
use App\Modules\Platform\Http\MessagingController;
use App\Modules\Platform\Http\MonitoringController;
use App\Modules\Platform\Http\OverviewController;
use App\Modules\Platform\Http\PlatformAiController;
use App\Modules\Platform\Http\PlatformAuthController;
use App\Modules\Platform\Http\PlatformSettingsController;
use App\Modules\Platform\Http\PlatformUsageController;
use App\Modules\Platform\Http\RestaurantController;
use App\Modules\Platform\Http\WhatsAppWebhookController;
use App\Modules\PlatformFinance\Http\AccountController;
use App\Modules\PlatformFinance\Http\CommissionController;
use App\Modules\PlatformFinance\Http\DistributionController;
use App\Modules\PlatformFinance\Http\EquityController;
use App\Modules\PlatformFinance\Http\ExpenseController;
use App\Modules\PlatformFinance\Http\IncomeController;
use App\Modules\PlatformFinance\Http\InvoiceController;
use App\Modules\PlatformFinance\Http\PlanController;
use App\Modules\PlatformFinance\Http\ProfitLossController;
use App\Modules\PlatformFinance\Http\SubscriptionController;
use App\Modules\QRManagement\Http\TableController;
use App\Modules\Support\Http\HelpController;
use App\Modules\Support\Http\HelpSubscriptionController;
use App\Modules\Support\Http\OnlinePaymentController;
use App\Modules\Support\Http\PlatformNotificationController;
use App\Modules\Support\Http\RequestCenterController;
use App\Modules\Support\Http\SupportCenterController;
use App\Modules\Tenancy\Http\SettingsController;
use App\Modules\Website\Http\InquiryController;
use App\Modules\Website\Http\SiteController;
use Illuminate\Support\Facades\Route;

Route::prefix('v1')->group(function () {
    // Meta calls these; the address check and the signature are what protect them.
    // SSLCommerz posts here. Nothing posted is believed: the server asks SSLCommerz what happened.
    Route::match(['get', 'post'], 'webhooks/sslcommerz/return', [SslCommerzController::class, 'back'])->middleware('throttle:60,1,ssl-return');
    Route::post('webhooks/sslcommerz/ipn', [SslCommerzController::class, 'ipn'])->middleware('throttle:600,1,ssl-ipn');
    Route::get('webhooks/whatsapp', [WhatsAppWebhookController::class, 'verify'])->middleware('throttle:30,1,wa-verify');
    Route::post('webhooks/whatsapp', [WhatsAppWebhookController::class, 'receive'])->middleware('throttle:600,1,wa-events');

    // The public website: plans, contact details and sign-in addresses, and its contact and demo forms.
    Route::get('site', [SiteController::class, 'show'])->middleware('throttle:120,1,site');
    Route::post('site/inquiries', [SiteController::class, 'store'])->middleware('throttle:6,1,site-inquiry');

    Route::get('unsubscribe/{unsubscribe}', [UnsubscribeController::class, 'show'])->middleware('throttle:30,1,unsubscribe');
    Route::post('unsubscribe/{unsubscribe}', [UnsubscribeController::class, 'stop'])->middleware('throttle:30,1,unsubscribe');
    Route::post('auth/signup', [AuthController::class, 'signup'])->middleware('throttle:10,1,auth');
    Route::post('auth/login', [AuthController::class, 'login'])->middleware('throttle:10,1,auth');
    Route::post('auth/device/enrol', [PinController::class, 'enrol'])->middleware('throttle:10,1,device-enrol');
    Route::get('auth/device/staff', [PinController::class, 'staff'])->middleware('throttle:60,1,device-staff');
    Route::post('auth/pin-login', [PinController::class, 'login'])->middleware('throttle:20,1,pin-login');
    Route::post('platform/auth/login', [PlatformAuthController::class, 'login'])->middleware('throttle:5,1,platform-login');

    Route::post('auth/password/forgot', [PasswordResetController::class, 'forgot'])->middleware('throttle:5,1,forgot');
    Route::post('auth/password/reset', [PasswordResetController::class, 'reset'])->middleware('throttle:10,1,reset');

    // Diner (public): the QR token resolves tenant and table.
    Route::prefix('t/{token}')->middleware(['throttle:600,1,diner', ResolveTableFromToken::class])->group(function () {
        Route::get('/', [DinerController::class, 'show']);
        Route::get('menu', [DinerController::class, 'menu']);
        Route::post('quote', [DinerController::class, 'quote'])->middleware('throttle:120,1,quote');
        Route::post('otp', [DinerController::class, 'sendOtp'])->middleware('throttle:20,1,otp');
        Route::post('otp/verify', [DinerController::class, 'verifyOtp'])->middleware(['throttle:30,1,otp-verify', ResolveTableGuest::class]);
        Route::get('assistant', [AssistantController::class, 'show']);
        Route::post('guests', [GuestController::class, 'store'])->middleware('throttle:30,1,guest');
        Route::middleware(ResolveTableGuest::class)->group(function () {
            Route::get('cart', [TableCartController::class, 'index']);
            Route::post('cart', [TableCartController::class, 'store']);
            Route::patch('cart/{line}', [TableCartController::class, 'update']);
            Route::get('assistant/messages', [AssistantController::class, 'index']);
            Route::post('assistant/messages', [AssistantController::class, 'store'])->middleware('throttle:20,1,assistant');
            Route::post('assistant/actions/{action}', [AssistantController::class, 'act'])->middleware('throttle:30,1,assistant-act');
        });
        Route::post('requests', [DinerController::class, 'requestService'])->middleware('throttle:20,1,service');
        Route::post('orders', [DinerController::class, 'placeOrder'])->middleware(ResolveTableGuest::class);
        Route::get('orders/{order}', [DinerController::class, 'track']);
        Route::get('orders/{order}/bill', [DinerController::class, 'bill']);
        Route::post('orders/{order}/receipt', [DinerController::class, 'emailReceipt'])->middleware('throttle:5,1,receipt');
        Route::post('orders/{order}/review', [DinerController::class, 'review'])->middleware('throttle:20,1,review');
        Route::post('orders/{order}/payments', [DinerController::class, 'pay']);
        Route::post('orders/{order}/payments/{payment}/confirm', [DinerController::class, 'confirmPayment']);
    });

    Route::middleware('auth:sanctum')->group(function () {
        Route::post('auth/logout', [AuthController::class, 'logout']);
        Route::get('me', [AuthController::class, 'me']);

        // DineFlow's own admin. Platform accounts only; restaurant staff get 403 on every route here.
        Route::middleware(['platform', 'throttle:240,1,platform'])->prefix('platform')->group(function () {
            Route::get('me', [PlatformAuthController::class, 'me']);
            Route::post('auth/logout', [PlatformAuthController::class, 'logout']);
            Route::get('overview', [OverviewController::class, 'index'])->middleware('platform.can:overview.view');
            Route::get('activity', [ActivityController::class, 'index'])->middleware('platform.can:audit.view');
            Route::get('usage', [PlatformUsageController::class, 'index'])->middleware('platform.can:usage.view');
            Route::get('usage/records', [PlatformUsageController::class, 'records'])->middleware('platform.can:usage.view');
            Route::middleware('platform.can:ai.manage')->prefix('ai')->group(function () {
                Route::get('/', [PlatformAiController::class, 'show']);
                Route::put('settings', [PlatformAiController::class, 'settings']);
                Route::post('models', [PlatformAiController::class, 'store']);
                Route::put('models/{model}', [PlatformAiController::class, 'update']);
                Route::delete('models/{model}', [PlatformAiController::class, 'destroy']);
                Route::post('models/{model}/test', [PlatformAiController::class, 'test']);
                Route::put('keys/{kind}', [PlatformAiController::class, 'saveKey']);
                Route::delete('keys/{kind}', [PlatformAiController::class, 'removeKey']);
            });

            Route::middleware('platform.can:settings.manage')->group(function () {
                Route::get('settings', [PlatformSettingsController::class, 'show']);
                Route::patch('settings', [PlatformSettingsController::class, 'update']);
                Route::post('credentials', [PlatformSettingsController::class, 'store']);
                Route::delete('credentials/{credential}', [PlatformSettingsController::class, 'destroy']);
            });
            Route::get('restaurants', [RestaurantController::class, 'index'])->middleware('platform.can:restaurants.view');
            Route::get('restaurants/{restaurant}', [RestaurantController::class, 'show'])->middleware('platform.can:restaurants.view');
            Route::middleware('platform.can:restaurants.manage')->group(function () {
                Route::post('restaurants', [RestaurantController::class, 'store'])->middleware('throttle:20,1,platform-create');
                Route::patch('restaurants/{restaurant}', [RestaurantController::class, 'update']);
                Route::post('restaurants/{restaurant}/suspend', [RestaurantController::class, 'suspend']);
                Route::post('restaurants/{restaurant}/activate', [RestaurantController::class, 'activate']);
                Route::put('restaurants/{restaurant}/online-payments', [RestaurantController::class, 'onlinePayments']);
                Route::put('restaurants/{restaurant}/otp', [RestaurantController::class, 'otp']);
                Route::post('restaurants/{restaurant}/invitation', [RestaurantController::class, 'invitation'])->middleware('throttle:10,1,platform-invite');
            });
            Route::middleware('platform.can:plans.view')->group(function () {
                Route::get('plans', [PlanController::class, 'index']);
                Route::get('subscriptions', [SubscriptionController::class, 'index']);
                Route::get('restaurants/{restaurant}/billing', [SubscriptionController::class, 'forRestaurant']);
            });
            Route::middleware('platform.can:plans.manage')->group(function () {
                Route::post('plans', [PlanController::class, 'store']);
                Route::patch('plans/{plan}', [PlanController::class, 'update']);
                Route::post('subscriptions', [SubscriptionController::class, 'store']);
                Route::patch('subscriptions/{subscription}', [SubscriptionController::class, 'change']);
                Route::post('subscriptions/{subscription}/renew', [SubscriptionController::class, 'renew']);
                Route::post('subscriptions/{subscription}/cancel', [SubscriptionController::class, 'cancel']);
                Route::post('subscriptions/{subscription}/resume', [SubscriptionController::class, 'resume']);
            });
            Route::middleware('platform.can:payments.view')->group(function () {
                Route::get('invoices', [InvoiceController::class, 'index']);
                Route::get('invoices/{invoice}', [InvoiceController::class, 'show']);
                Route::get('payments', [InvoiceController::class, 'payments']);
                Route::get('payment-accounts', [AccountController::class, 'options']);
            });
            Route::middleware('platform.can:payments.record')->group(function () {
                Route::post('invoices', [InvoiceController::class, 'store']);
                Route::post('invoices/{invoice}/void', [InvoiceController::class, 'void']);
                Route::post('invoices/{invoice}/payments', [InvoiceController::class, 'pay']);
            });
            Route::middleware('platform.can:finance.view')->prefix('finance')->group(function () {
                Route::get('categories', [IncomeController::class, 'categories']);
                Route::get('expenses', [ExpenseController::class, 'index']);
                Route::get('expenses/{expense}/attachment', [ExpenseController::class, 'attachment']);
                Route::get('recurring', [ExpenseController::class, 'recurring']);
                Route::get('incomes', [IncomeController::class, 'index']);
                Route::get('revenue', [IncomeController::class, 'revenue']);
                Route::get('accounts', [AccountController::class, 'index']);
                Route::get('accounts/{account}/transactions', [AccountController::class, 'transactions']);
                Route::get('transfers', [AccountController::class, 'transfers']);
            });
            Route::get('finance/profit-loss', [ProfitLossController::class, 'show'])->middleware('platform.can:reports.view');
            Route::get('finance/profit-loss/records', [ProfitLossController::class, 'records'])->middleware('platform.can:reports.view');
            Route::middleware('platform.can:finance.manage')->prefix('finance')->group(function () {
                Route::post('categories', [IncomeController::class, 'storeCategory']);
                Route::patch('categories/{category}', [IncomeController::class, 'updateCategory']);
                Route::post('expenses', [ExpenseController::class, 'store']);
                Route::patch('expenses/{expense}', [ExpenseController::class, 'update']);
                Route::post('expenses/{expense}/pay', [ExpenseController::class, 'pay']);
                Route::post('expenses/{expense}/void', [ExpenseController::class, 'void']);
                Route::post('recurring', [ExpenseController::class, 'storeRecurring']);
                Route::patch('recurring/{recurring}', [ExpenseController::class, 'updateRecurring']);
                Route::post('incomes', [IncomeController::class, 'store']);
                Route::post('incomes/{income}/void', [IncomeController::class, 'void']);
                Route::post('accounts', [AccountController::class, 'store']);
                Route::patch('accounts/{account}', [AccountController::class, 'update']);
                Route::post('transfers', [AccountController::class, 'transfer']);
            });
            Route::post('payments/{payment}/refunds', [InvoiceController::class, 'refund'])->middleware('platform.can:payments.refund');

            // Equity: shareholders, the share ledger, investments, profit distributions and commissions.
            Route::get('shareholders', [EquityController::class, 'index'])->middleware('platform.can:shareholders.view');
            Route::get('shareholders/{shareholder}/ledger', [EquityController::class, 'ledger'])->middleware('platform.can:shareholders.view');
            Route::get('shareholders/investments', [EquityController::class, 'investments'])->middleware('platform.can:shareholders.view');
            Route::get('shareholders/distributions', [DistributionController::class, 'index'])->middleware('platform.can:shareholders.view');
            Route::get('commissions/agreements', [CommissionController::class, 'agreements'])->middleware('platform.can:shareholders.view');
            Route::get('commissions/entries', [CommissionController::class, 'entries'])->middleware('platform.can:shareholders.view');
            Route::middleware('platform.can:shareholders.manage')->group(function () {
                Route::post('shareholders', [EquityController::class, 'store']);
                Route::patch('shareholders/{shareholder}', [EquityController::class, 'update']);
                Route::post('shareholders/issues', [EquityController::class, 'issue']);
                Route::post('shareholders/transfers', [EquityController::class, 'transfer']);
                Route::post('shareholders/investments', [EquityController::class, 'storeInvestment']);
                Route::post('shareholders/distributions', [DistributionController::class, 'store']);
                Route::post('shareholders/distributions/{distribution}/pay', [DistributionController::class, 'pay']);
                Route::post('commissions/agreements', [CommissionController::class, 'storeAgreement']);
                Route::patch('commissions/agreements/{agreement}', [CommissionController::class, 'updateAgreement']);
                Route::post('commissions/agreements/{agreement}/accrue', [CommissionController::class, 'accrue']);
                Route::post('commissions/entries/{entry}/pay', [CommissionController::class, 'pay']);
            });

            // Messages DineFlow sends, and system health.
            Route::get('messaging', [MessagingController::class, 'index'])->middleware('platform.can:messaging.view');
            Route::get('messaging/templates', [MessagingController::class, 'templates'])->middleware('platform.can:messaging.send');
            Route::post('messaging', [MessagingController::class, 'store'])->middleware(['platform.can:messaging.send', 'throttle:30,1,platform-message']);
            Route::get('monitoring', [MonitoringController::class, 'index'])->middleware('platform.can:monitoring.view');

            // Support Center: tickets and subscription requests from restaurants.
            Route::get('notifications', [PlatformNotificationController::class, 'index']);
            Route::post('notifications/read', [PlatformNotificationController::class, 'read']);
            Route::middleware('platform.can:support.view')->group(function () {
                Route::get('support/tickets', [SupportCenterController::class, 'index']);
                Route::get('support/people', [SupportCenterController::class, 'people']);
                Route::get('support/tickets/{ticket}', [SupportCenterController::class, 'show']);
                Route::get('support/attachments/{attachment}', [SupportCenterController::class, 'attachment']);
                Route::get('support/inquiries', [InquiryController::class, 'index']);
                Route::get('support/inquiries/{inquiry}', [InquiryController::class, 'show']);
            });
            Route::middleware('platform.can:support.manage')->group(function () {
                Route::post('support/tickets/{ticket}/messages', [SupportCenterController::class, 'reply'])->middleware('throttle:60,1,platform-ticket-reply');
                Route::patch('support/tickets/{ticket}', [SupportCenterController::class, 'update']);
                Route::patch('support/inquiries/{inquiry}', [InquiryController::class, 'update']);
            });
            Route::middleware('platform.can:requests.view')->group(function () {
                Route::get('support/requests', [RequestCenterController::class, 'index']);
                Route::get('support/requests/{subscriptionRequest}', [RequestCenterController::class, 'show']);
            });
            Route::middleware('platform.can:requests.manage')->group(function () {
                Route::post('support/requests/{subscriptionRequest}/clarify', [RequestCenterController::class, 'clarify']);
                Route::post('support/requests/{subscriptionRequest}/approve', [RequestCenterController::class, 'approve']);
                Route::post('support/requests/{subscriptionRequest}/reject', [RequestCenterController::class, 'reject']);
                Route::post('support/requests/{subscriptionRequest}/process', [RequestCenterController::class, 'process']);
            });
            Route::middleware('platform.can:admins.manage')->group(function () {
                Route::get('permissions', [AccessController::class, 'permissions']);
                Route::get('roles', [AccessController::class, 'roles']);
                Route::post('roles', [AccessController::class, 'storeRole']);
                Route::patch('roles/{role}', [AccessController::class, 'updateRole']);
                Route::delete('roles/{role}', [AccessController::class, 'destroyRole']);
                Route::get('admins', [AccessController::class, 'admins']);
                Route::post('admins', [AccessController::class, 'storeAdmin'])->middleware('throttle:20,1,platform-admin-create');
                Route::patch('admins/{admin}', [AccessController::class, 'updateAdmin']);
                Route::post('admins/{admin}/disable', [AccessController::class, 'disable']);
                Route::post('admins/{admin}/enable', [AccessController::class, 'enable']);
                Route::post('admins/{admin}/password', [AccessController::class, 'resetPassword'])->middleware('throttle:10,1,platform-admin-pw');
            });
        });

        // Dashboard: tenant comes from the authenticated user only.
        Route::middleware(SetTenantFromUser::class)->prefix('dashboard')->group(function () {
            // Every staff role.
            Route::get('restaurant', [AuthController::class, 'restaurant']);
            Route::get('settings', [SettingsController::class, 'show']);
            Route::get('menu', [MenuController::class, 'index']);
            Route::get('tables', [TableController::class, 'index']);
            Route::get('orders', [StaffOrderController::class, 'index']);
            Route::patch('orders/{order}/status', [StaffOrderController::class, 'updateStatus']);
            Route::patch('orders/{order}/items/{item}', [StaffOrderController::class, 'advanceItem']);
            Route::get('requests', [OperationsController::class, 'requests']);
            Route::patch('requests/{serviceRequest}', [OperationsController::class, 'completeRequest']);
            Route::get('stock', [OperationsController::class, 'stock']);
            Route::patch('stock/{stock}', [OperationsController::class, 'updateStock']);

            // Floor: ordering for a table and taking money.
            Route::middleware('role:owner,waiter')->group(function () {
                Route::post('orders', [StaffOrderController::class, 'store']);
                Route::get('orders/history', [StaffOrderController::class, 'history']);
                Route::get('bills', [BillController::class, 'index']);
                Route::post('bills/{session}/settle', [BillController::class, 'settle']);
            });

            Route::middleware('role:owner')->group(function () {
                Route::patch('settings', [SettingsController::class, 'update']);
                Route::post('tables', [TableController::class, 'store']);
                Route::patch('tables/{table}', [TableController::class, 'update']);
                Route::post('tables/{table}/qr', [TableController::class, 'issueQr']);
                Route::delete('tables/{table}/qr', [TableController::class, 'revokeQr']);
                Route::post('menu/categories', [MenuController::class, 'storeCategory']);
                Route::patch('menu/categories/{category}', [MenuController::class, 'updateCategory']);
                Route::delete('menu/categories/{category}', [MenuController::class, 'destroyCategory']);
                Route::post('menu/items', [MenuController::class, 'storeItem']);
                Route::post('menu/items/{item}', [MenuController::class, 'updateItem']); // POST for multipart uploads
                Route::delete('menu/items/{item}', [MenuController::class, 'destroyItem']);
                Route::get('offers', [OfferController::class, 'index']);
                Route::post('offers', [OfferController::class, 'store']);
                Route::delete('offers/{offer}', [OfferController::class, 'destroy']);

                Route::get('payment-account', [PaymentAccountController::class, 'show']);
                Route::put('payment-account', [PaymentAccountController::class, 'update']);
                Route::delete('payment-account', [PaymentAccountController::class, 'destroy']);
                Route::post('payment-account/test', [PaymentAccountController::class, 'test'])->middleware('throttle:10,1,payment-test');
                Route::get('payments', [BillController::class, 'payments']);
                Route::post('payments/{payment}/refund', [BillController::class, 'refund']);
                Route::get('reports/daily', [ReportController::class, 'daily']);
                Route::get('activity', [ReportController::class, 'activity']);
                // AI waiter control center: owner only.
                Route::prefix('assistant')->group(function () {
                    Route::get('usage', [UsageController::class, 'index']);
                    Route::get('config', [ConfigController::class, 'show']);
                    Route::put('config/draft', [ConfigController::class, 'saveDraft']);
                    Route::delete('config/draft', [ConfigController::class, 'discardDraft']);
                    Route::post('config/publish', [ConfigController::class, 'publish']);
                    Route::get('config/versions', [ConfigController::class, 'versions']);
                    Route::post('config/versions/{version}/restore', [ConfigController::class, 'restore'])->whereNumber('version');
                    Route::post('playground/conversations', [PlaygroundController::class, 'store'])->middleware('throttle:20,1,playground-new');
                    Route::get('playground/conversations/{conversation}', [PlaygroundController::class, 'show']);
                    Route::post('playground/conversations/{conversation}/messages', [PlaygroundController::class, 'message'])->middleware('throttle:20,1,playground');
                    Route::post('playground/conversations/{conversation}/actions/{action}', [PlaygroundController::class, 'act']);
                    Route::get('conversations', [ConversationController::class, 'index']);
                    Route::get('conversations/{conversation}', [ConversationController::class, 'show']);
                    Route::delete('conversations/{conversation}', [ConversationController::class, 'destroy']);
                });
                // Help and subscription: tickets and subscription requests to DineFlow.
                Route::prefix('help')->group(function () {
                    Route::get('tickets', [HelpController::class, 'index']);
                    Route::post('tickets', [HelpController::class, 'store'])->middleware('throttle:10,1,help-ticket');
                    Route::get('tickets/{ticket}', [HelpController::class, 'show']);
                    Route::post('tickets/{ticket}/messages', [HelpController::class, 'reply'])->middleware('throttle:30,1,help-reply');
                    Route::post('tickets/{ticket}/close', [HelpController::class, 'close']);
                    Route::post('tickets/{ticket}/reopen', [HelpController::class, 'reopen']);
                    Route::get('attachments/{attachment}', [HelpController::class, 'attachment']);
                    Route::get('notifications', [HelpController::class, 'notifications']);
                    Route::post('notifications/read', [HelpController::class, 'readNotifications']);
                    Route::get('subscription', [HelpSubscriptionController::class, 'show']);
                    Route::get('plans', [HelpSubscriptionController::class, 'plans']);
                    Route::get('requests', [HelpSubscriptionController::class, 'index']);
                    Route::post('requests', [HelpSubscriptionController::class, 'store'])->middleware('throttle:10,1,help-request');
                    Route::post('invoices/{invoice}/pay', [OnlinePaymentController::class, 'start'])->middleware('throttle:20,1,help-pay');
                    Route::get('payments/{attempt}', [OnlinePaymentController::class, 'show']);
                    Route::post('payments/{attempt}/check', [OnlinePaymentController::class, 'check'])->middleware('throttle:60,1,help-pay-check');
                    Route::post('payments/{attempt}/mock', [OnlinePaymentController::class, 'mock'])->middleware('throttle:20,1,help-pay-mock');
                    Route::get('requests/{subscriptionRequest}', [HelpSubscriptionController::class, 'showRequest']);
                    Route::post('requests/{subscriptionRequest}/reply', [HelpSubscriptionController::class, 'reply'])->middleware('throttle:30,1,help-request-reply');
                    Route::post('requests/{subscriptionRequest}/withdraw', [HelpSubscriptionController::class, 'withdraw']);
                });
                Route::get('reviews', [ReviewController::class, 'index']);
                Route::get('marketing', [MarketingController::class, 'index']);
                Route::post('coupons', [MarketingController::class, 'store']);
                Route::delete('coupons/{coupon}', [MarketingController::class, 'destroy']);
                Route::patch('follow-up', [MarketingController::class, 'updateFollowUp']);
                Route::post('follow-up/send', [MarketingController::class, 'sendNow'])->middleware('throttle:10,1,follow-up');
                Route::get('staff', [OperationsController::class, 'staff']);
                Route::put('staff/{user}/pin', [PinController::class, 'setPin'])->middleware('throttle:30,1,staff-pin');
                Route::get('devices', [PinController::class, 'devices']);
                Route::post('devices', [PinController::class, 'addDevice'])->middleware('throttle:20,1,devices');
                Route::delete('devices/{device}', [PinController::class, 'revokeDevice']);
                Route::post('staff', [OperationsController::class, 'addStaff'])->middleware('throttle:20,1,staff');
                Route::get('expenses', [OperationsController::class, 'expenses']);
                Route::post('expenses', [OperationsController::class, 'addExpense']);
                Route::delete('expenses/{expense}', [OperationsController::class, 'deleteExpense']);
                Route::post('stock', [OperationsController::class, 'addStock']);
                Route::delete('stock/{stock}', [OperationsController::class, 'deleteStock']);
            });
        });
    });
});
