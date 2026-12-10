<?php
// Sign orders from the Signs page. Price (same rule as lib/signPrice.ts, both from carver.config.json "signs"):
// a base price up to N letters, a price per extra letter, a maximum online; only letters and numbers count.
// The deposit share (payments.depositPercent, usually half) now, the rest at pickup.
// A thank-you code or gift certificate (any value left on it) comes off the deposit first.
// 1. Saves the order in ../<requestsDir>/ (private, survives deploys).
// 2. If Square is connected (../<secretsFile>, see below), creates a Square invoice for the sign
//    with a DEPOSIT (minus any code) due now and the BALANCE due when it is ready, publishes it (Square emails
//    it to the customer) and returns its payment page link for the "Pay the deposit" button.
//    GET /order.php?check=1 says whether the secrets file is found and the Square key works (yes/no only).
// 3. Emails the owner the order (with the invoice link, or a note to send the invoice by hand).
//
// ../<server.secretsFile> (one folder above public_html, never in git) looks like:
//   <?php return ['square_token' => 'EAAA...', 'square_location' => 'L...', 'square_env' => 'production'];
// Without it, orders still work and the owner sends the Square invoice by hand.

require __DIR__ . '/site-common.php';
require_feature('signs');

define('FROM_NAME', SITE_NAME . ' website');
define('SIGN_BASE_CENTS', (int)CARVER['signs']['price'] * 100);
define('INCLUDED_LETTERS', (int)CARVER['signs']['includedLetters']);
define('EXTRA_LETTER_CENTS', (int)CARVER['signs']['extraLetter'] * 100);
define('MAX_LETTERS', (int)CARVER['signs']['maxLetters']);
define('READY_DAYS', (int)CARVER['signs']['readyDays']);
define('READY_TEXT', CARVER['signs']['readyText']); // "within 2 weeks"
// "in 2 weeks" / "in 10 days": when the balance is due.
define('BALANCE_DUE_TEXT', READY_DAYS % 7 === 0 ? 'in ' . (READY_DAYS / 7) . (READY_DAYS === 7 ? ' week' : ' weeks') : 'in ' . READY_DAYS . ' days');
const MAX_PER_HOUR = 5;
define('PICKUPS', pickup_labels());

date_default_timezone_set(site_timezone());
header('Content-Type: application/json; charset=utf-8');
header('X-Content-Type-Options: nosniff');
header('Cache-Control: no-store');

function reply(int $code, array $body): void {
    http_response_code($code);
    echo json_encode($body, JSON_UNESCAPED_SLASHES);
    exit;
}
function field(string $name, int $max = 2000): string {
    $v = isset($_POST[$name]) && is_string($_POST[$name]) ? $_POST[$name] : '';
    $v = trim(str_replace("\r\n", "\n", $v));
    return function_exists('mb_substr') ? mb_substr($v, 0, $max) : substr($v, 0, $max);
}
function one_line(string $v): string {
    return trim(preg_replace('/[\r\n\t]+/', ' ', $v));
}
/** Letters and numbers count, spaces and marks are free. */
function sign_letters(string $wording): array {
    $letters = (int)preg_match_all('/[\p{L}\p{N}]/u', $wording);
    $extra = max(0, $letters - INCLUDED_LETTERS);
    return ['letters' => $letters, 'extra' => $extra, 'full' => SIGN_BASE_CENTS + $extra * EXTRA_LETTER_CENTS];
}

// ---------- Request ----------
if (($_SERVER['REQUEST_METHOD'] ?? '') === 'GET' && isset($_GET['check'])) {
    // Setup check: is ../<server.secretsFile> found, and does Square accept its key for this location? Yes/no only.
    $cfg = load_config();
    $keyWorks = false;
    if ($cfg && function_exists('curl_init')) {
        try {
            $loc = square_call($cfg, '/v2/locations/' . rawurlencode($cfg['square_location']), null);
            $keyWorks = ($loc['location']['status'] ?? '') === 'ACTIVE';
        } catch (Throwable $e) {
            $keyWorks = false;
        }
    }
    reply(200, ['ok' => true, 'configFound' => $cfg !== null, 'squareKeyWorks' => $keyWorks]);
}
if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'POST') reply(405, ['ok' => false, 'error' => 'POST only']);
if (field('website') !== '') reply(200, ['ok' => true]); // bots fill the hidden field

$wording = one_line(field('wording', 70)); // spaces and marks are free, so leave room beyond the 30 letters
$notes = field('notes', 1000);
$pickup = field('pickup', 20);
$name = one_line(field('name', 120));
$email = one_line(field('email', 200));
$phone = one_line(field('phone', 40));
$code = normalize_code(field('code', 30));
if ($wording === '') reply(422, ['ok' => false, 'error' => 'Please type exactly what the sign should say.']);
$sign = sign_letters($wording);
if ($sign['letters'] === 0) reply(422, ['ok' => false, 'error' => 'Please type exactly what the sign should say.']);
if ($sign['letters'] > MAX_LETTERS) reply(422, ['ok' => false, 'error' => 'Online orders go up to ' . MAX_LETTERS . ' letters. For a longer sign, please call or text ' . SITE_PHONE . '.']);
if (!isset(PICKUPS[$pickup])) reply(422, ['ok' => false, 'error' => 'Please choose where you will pick it up.']);
if ($name === '') reply(422, ['ok' => false, 'error' => 'Please add your name.']);
if (!filter_var($email, FILTER_VALIDATE_EMAIL)) reply(422, ['ok' => false, 'error' => 'Please add a valid email for your Square invoice.']);

$base = private_dir();
if ($base === null) reply(500, ['ok' => false, 'error' => 'Could not save the order. Please call or text ' . SITE_PHONE . '.']);

$ip = trim(explode(',', $_SERVER['HTTP_X_FORWARDED_FOR'] ?? $_SERVER['REMOTE_ADDR'] ?? 'unknown')[0]);
$rateFile = $base . '/rate-order-' . substr(hash('sha256', $ip . 'lcc'), 0, 16) . '.txt';
$recent = array_filter(is_readable($rateFile) ? array_map('intval', file($rateFile, FILE_IGNORE_NEW_LINES)) : [], fn($t) => $t > time() - 3600);
if (count($recent) >= MAX_PER_HOUR) reply(429, ['ok' => false, 'error' => 'Too many orders from here. Please call or text ' . SITE_PHONE . '.']);
$recent[] = time();
@file_put_contents($rateFile, implode("\n", $recent));

$id = 'S' . date('ymd') . '-' . strtoupper(bin2hex(random_bytes(2)));

// Code: checked and used in one step so it can't be used twice (a gift certificate keeps what's left).
$full = $sign['full'];
$discount = 0;
$codeLabel = '';
if ($code !== '') {
    $used = use_code($base, $code, $id, $email, $full);
    if (!$used) reply(422, ['ok' => false, 'error' => "That code isn't right or was already used. Check it, or leave the box empty."]);
    $discount = $used['cents'];
    $codeLabel = ($used['kind'] === 'gift' ? 'Gift certificate ' : 'Thank-you code ') . $code;
}
['total' => $total, 'deposit' => $deposit, 'balance' => $balance] = split_payment($full, $discount);

$dir = $base . '/' . date('Y-m-d-His') . '-order-' . $id;
@mkdir($dir, 0700);
$priceText = money($full) . ($sign['extra'] > 0 ? ' (' . $sign['letters'] . ' letters: ' . money(SIGN_BASE_CENTS) . ' + ' . $sign['extra'] . ' extra x ' . money(EXTRA_LETTER_CENTS) . ')' : ' (' . $sign['letters'] . ' letters)')
    . ($discount > 0 ? " minus $codeLabel " . money($discount) . ' = ' . money($total) : '')
    . ': ' . money($deposit) . ' deposit, ' . money($balance) . ' at pickup';

// ---------- Square invoice (only if connected) ----------
$cfg = load_config();
$invoiceUrl = null;
$squareNote = 'Square is not connected yet: send the ' . money($deposit) . ' deposit invoice from Square yourself.';
if ($total === 0) {
    $squareNote = "Paid in full with $codeLabel. No Square invoice needed.";
} elseif ($cfg && function_exists('curl_init')) {
    try {
        $customerId = square_customer($cfg, $id, $name, $email, $phone);
        $lines = [['name' => 'Chainsaw-carved sign (up to ' . INCLUDED_LETTERS . ' letters)', 'cents' => SIGN_BASE_CENTS, 'note' => 'Wording: ' . $wording]];
        if ($sign['extra'] > 0) $lines[] = ['name' => 'Extra letters', 'cents' => EXTRA_LETTER_CENTS, 'qty' => $sign['extra']];
        $inv = square_deposit_invoice(
            $cfg, $id, $customerId, $lines,
            $discount ? ['name' => $codeLabel, 'cents' => $discount] : null,
            $deposit, READY_DAYS,
            'Chainsaw sign: ' . $wording,
            "Carved sign reading \"$wording\". " . money($deposit) . ' deposit now' . ($deposit === 0 ? ' (covered by your gift certificate)' : '') . ', ' . money($balance) . ' at pickup.'
                . ($discount ? " $codeLabel: " . money($discount) . ' off.' : '')
                . ' Ready ' . READY_TEXT . '. Pickup: ' . PICKUPS[$pickup] . '. Thank you! ' . SITE_OWNER . ', ' . SITE_PHONE,
            'A reminder: your ' . money($deposit) . ' sign deposit is still open. Your sign gets started once it is paid. Thank you! ' . SITE_OWNER
        );
        $invoiceUrl = $inv['public_url'] ?? null;
        $squareNote = 'Square invoice ' . ($inv['invoice_number'] ?? $inv['id']) . ' sent to the customer (deposit ' . money($deposit) . ' due now, ' . money($balance) . ' balance due ' . BALANCE_DUE_TEXT . ').' . ($invoiceUrl ? "\nPayment page: $invoiceUrl" : '');
    } catch (Throwable $e) {
        $squareNote = "Square invoice FAILED, send it by hand. ({$e->getMessage()})";
    }
}

$text = implode("\n", [
    'NEW SIGN ORDER ' . $id, '',
    'Carve exactly: ' . $wording,
    'Notes: ' . ($notes !== '' ? $notes : 'none'),
    'Pickup: ' . PICKUPS[$pickup],
    'Price: ' . $priceText . '. Promised ' . READY_TEXT . ': by ' . date('D M j', strtotime('+' . READY_DAYS . ' days')) . '.',
    '', $squareNote, '',
    '---',
    'Name: ' . $name, 'Email: ' . $email, 'Phone: ' . ($phone !== '' ? $phone : 'not given'),
    'Ordered: ' . date('D M j, Y g:i a T'),
]) . "\n";
@file_put_contents($dir . '/order.txt', $text);

$headers = ['From: ' . FROM_NAME . ' <' . SITE_FROM_EMAIL . '>', 'MIME-Version: 1.0', 'Content-Type: text/plain; charset=UTF-8', 'Reply-To: ' . str_replace(['"', '<', '>'], '', $name) . ' <' . $email . '>'];
$subject = '=?UTF-8?B?' . base64_encode('Sign order: ' . $wording . ' (' . $name . ')') . '?=';
$emailed = site_mail(SITE_TO_EMAIL, $subject, $text, $headers);
@file_put_contents($dir . '/status.txt', ($emailed ? 'emailed' : 'EMAIL FAILED') . ' ' . date('c') . "\n" . $squareNote . "\n");

reply(200, ['ok' => true, 'orderId' => $id, 'invoiceUrl' => $invoiceUrl, 'total' => $total / 100, 'deposit' => $deposit / 100, 'balance' => $balance / 100, 'discount' => $discount / 100]);
