<?php
// Gift certificates from /gift/ (components/GiftForm.tsx).
// 1. Makes a Square invoice for the full amount, due today, emailed to the buyer, and returns its payment link.
// 2. Remembers the details in ../<requestsDir>/gift-pending.json under the Square invoice id.
// 3. Once the invoice is PAID, thanks.php (Hostinger cron, every 10 minutes) makes the GIFT-XXXXXX code and emails
//    the certificate to the buyer (and to the person it's for, if the buyer asked). The code works in the sign and
//    carving order forms, never expires, and can be spread over several orders.
// 4. Emails the owner.
// Amounts and business details come from carver.config.json ("gift", via site-common.php).

require __DIR__ . '/site-common.php';
require_feature('gift');

define('MIN_DOLLARS', (int)CARVER['gift']['minDollars']);
define('MAX_DOLLARS', (int)CARVER['gift']['maxDollars']);
const MAX_PER_HOUR = 5;

date_default_timezone_set(site_timezone());
header('Content-Type: application/json; charset=utf-8');
header('X-Content-Type-Options: nosniff');
header('Cache-Control: no-store');

function reply(int $code, array $body): void {
    http_response_code($code);
    echo json_encode($body, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE);
    exit;
}
function field(string $name, int $max = 300): string {
    $v = isset($_POST[$name]) && is_string($_POST[$name]) ? $_POST[$name] : '';
    return trim(mb_substr(preg_replace('/[\r\n\t]+/', ' ', $v), 0, $max));
}

if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'POST') reply(405, ['ok' => false, 'error' => 'POST only']);
if (field('website') !== '') reply(200, ['ok' => true]); // bots fill the hidden field

$dollars = (int)field('amount', 6);
$to = field('to', 80);
$message = field('message', 300);
$name = field('name', 120);
$email = field('email', 200);
$phone = field('phone', 40);
$sendTo = field('sendTo', 10) === 'them' ? 'them' : 'me';
$toEmail = field('toEmail', 200);
if ($dollars < MIN_DOLLARS || $dollars > MAX_DOLLARS) reply(422, ['ok' => false, 'error' => 'Gift certificates go from $' . MIN_DOLLARS . ' to $' . MAX_DOLLARS . '.']);
if ($to === '') reply(422, ['ok' => false, 'error' => 'Who is it for? Please add their name.']);
if ($name === '') reply(422, ['ok' => false, 'error' => 'Please add your name.']);
if (!filter_var($email, FILTER_VALIDATE_EMAIL)) reply(422, ['ok' => false, 'error' => 'Please add a valid email for your Square invoice.']);
if ($sendTo === 'them' && !filter_var($toEmail, FILTER_VALIDATE_EMAIL)) reply(422, ['ok' => false, 'error' => "Please add their email, or choose to get the certificate yourself."]);

$base = private_dir();
if ($base === null) reply(500, ['ok' => false, 'error' => 'Something went wrong. Please call or text ' . SITE_PHONE . '.']);
$ip = trim(explode(',', $_SERVER['HTTP_X_FORWARDED_FOR'] ?? $_SERVER['REMOTE_ADDR'] ?? 'unknown')[0]);
$rateFile = $base . '/rate-gift-' . substr(hash('sha256', $ip . 'lcc'), 0, 16) . '.txt';
$recent = array_filter(is_readable($rateFile) ? array_map('intval', file($rateFile, FILE_IGNORE_NEW_LINES)) : [], fn($t) => $t > time() - 3600);
if (count($recent) >= MAX_PER_HOUR) reply(429, ['ok' => false, 'error' => 'Too many tries from here. Please call or text ' . SITE_PHONE . '.']);
$recent[] = time();
@file_put_contents($rateFile, implode("\n", $recent));

$id = 'G' . date('ymd') . '-' . strtoupper(bin2hex(random_bytes(2)));
$cents = $dollars * 100;
$details = ['id' => $id, 'amount' => $cents, 'to' => $to, 'from' => $name, 'message' => $message, 'buyerEmail' => $email, 'buyerPhone' => $phone,
    'sendTo' => $sendTo, 'recipientEmail' => $sendTo === 'them' ? $toEmail : '', 'created' => date('c')];

$cfg = load_config();
$invoiceUrl = null;
$note = 'Square is not connected: send a ' . money($cents) . ' invoice by hand, then make the certificate yourself.';
if ($cfg && function_exists('curl_init')) {
    try {
        $customerId = square_customer($cfg, $id, $name, $email, $phone);
        $created = square_call($cfg, '/v2/orders', ['idempotency_key' => "$id-order", 'order' => [
            'location_id' => $cfg['square_location'], 'customer_id' => $customerId, 'reference_id' => $id,
            'line_items' => [['name' => "Gift certificate for $to", 'quantity' => '1', 'base_price_money' => ['amount' => $cents, 'currency' => 'USD'],
                'note' => 'Good for any chainsaw ' . goods_word() . '. Never expires.']],
        ]]);
        $today = (new DateTime('now', new DateTimeZone($cfg['square_timezone'] ?? site_timezone())))->format('Y-m-d');
        $inv = square_call($cfg, '/v2/invoices', ['idempotency_key' => "$id-invoice", 'invoice' => [
            'location_id' => $cfg['square_location'], 'order_id' => $created['order']['id'],
            'primary_recipient' => ['customer_id' => $customerId], 'delivery_method' => 'EMAIL',
            'title' => mb_substr('Gift certificate: ' . money($cents) . " for $to", 0, 255),
            'description' => 'A ' . money($cents) . ' ' . SITE_NAME . " gift certificate for $to. As soon as this is paid, the certificate code is emailed to "
                . ($sendTo === 'them' ? "$to ($toEmail) and to you" : 'you') . '. Thank you! ' . SITE_OWNER . ', ' . SITE_PHONE,
            'payment_requests' => [['request_type' => 'BALANCE', 'due_date' => $today]],
            'accepted_payment_methods' => ['card' => true, 'square_gift_card' => false, 'bank_account' => false, 'buy_now_pay_later' => false, 'cash_app_pay' => true],
        ]]);
        $pub = square_call($cfg, '/v2/invoices/' . rawurlencode($inv['invoice']['id']) . '/publish', ['idempotency_key' => "$id-publish", 'version' => $inv['invoice']['version'] ?? 0]);
        $invoiceUrl = $pub['invoice']['public_url'] ?? null;
        $details['invoice'] = $pub['invoice']['id'];
        with_json(gift_pending_file($base), function (array &$p) use ($details) { $p[$details['invoice']] = $details; });
        $note = 'Square invoice ' . ($pub['invoice']['invoice_number'] ?? '') . ' sent. The certificate code goes out by email as soon as it is paid.' . ($invoiceUrl ? "\nPayment page: $invoiceUrl" : '');
    } catch (Throwable $e) {
        $note = "Square invoice FAILED: send it by hand, then make the certificate yourself. ({$e->getMessage()})";
    }
}

$dir = $base . '/' . date('Y-m-d-His') . '-gift-' . $id;
@mkdir($dir, 0700);
$text = implode("\n", [
    'NEW GIFT CERTIFICATE ' . $id, '',
    'Amount: ' . money($cents),
    "For: $to" . ($sendTo === 'them' ? " (email it to $toEmail)" : ' (send to the buyer)'),
    'Message: ' . ($message !== '' ? $message : 'none'),
    '', $note, '',
    '---',
    "From: $name", "Email: $email", 'Phone: ' . ($phone !== '' ? $phone : 'not given'),
    'Ordered: ' . date('D M j, Y g:i a T'),
]) . "\n";
@file_put_contents($dir . '/order.txt', $text);
$headers = ['From: ' . SITE_NAME . ' website <' . SITE_FROM_EMAIL . '>', 'MIME-Version: 1.0', 'Content-Type: text/plain; charset=UTF-8', 'Reply-To: ' . str_replace(['"', '<', '>'], '', $name) . " <$email>"];
site_mail(SITE_TO_EMAIL, '=?UTF-8?B?' . base64_encode('Gift certificate: ' . money($cents) . " for $to ($name)") . '?=', $text, $headers);

reply(200, ['ok' => true, 'giftId' => $id, 'invoiceUrl' => $invoiceUrl, 'amount' => $dollars]);
