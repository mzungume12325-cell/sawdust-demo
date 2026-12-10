<?php
// Shared helpers for the order, gift, thank-you, contact and editor scripts. Only defines functions and constants:
// opening it in a browser does nothing. The business details come from carver-config.php, which
// scripts/apply-config.mjs writes from carver.config.json (no secrets in it).

require_once __DIR__ . '/carver-config.php';

define('SITE_TO_EMAIL', CARVER['contact']['email']);
define('SITE_FROM_EMAIL', CARVER['server']['fromEmail']);
define('SITE_GOOGLE_REVIEW_URL', CARVER['links']['googleReviews'] ?? '');
define('SITE_PHONE', CARVER['contact']['phone']);
define('SITE_NAME', CARVER['business']['name']);
define('SITE_OWNER', CARVER['business']['owner']);
define('SITE_URL', CARVER['url']);
define('THANKS_CODE_CENTS', (int)round((CARVER['payments']['thanksCodeDollars'] ?? 5) * 100)); // off the next order
const THANKS_CODE_PREFIX = 'THANKS-';

/** Is this optional page turned on in the config (signs, onSite, gift, blog, editor)? */
function feature_on(string $page): bool {
    return !empty(CARVER['pages'][$page]);
}

/** What codes and gift certificates are good for: "sign or carving" while the Signs page is on, else "carving". */
function goods_word(): string {
    return feature_on('signs') ? 'sign or carving' : 'carving';
}

/** Answers 404 (JSON) and stops when an optional page is turned off in the config. */
function require_feature(string $page): void {
    if (feature_on($page)) return;
    http_response_code(404);
    header('Content-Type: application/json; charset=utf-8');
    echo json_encode(['ok' => false, 'error' => 'Not found.']);
    exit;
}

/** The pickup places from the config: id => label for emails, e.g. "the shop in Your Town (weekdays)". */
function pickup_labels(): array {
    $out = [];
    foreach (CARVER['pickup'] as $p) $out[$p['id']] = $p['emailLabel'];
    return $out;
}

/** The time zone everything is written in (the carver's own). */
function site_timezone(): string {
    return CARVER['location']['timezone'] ?? 'America/Chicago';
}

function money(int $cents): string {
    return '$' . ($cents % 100 === 0 ? (string)intdiv($cents, 100) : number_format($cents / 100, 2));
}

/** ../<server.secretsFile> (one folder above public_html, never in git). Null when Square isn't set up. */
function load_config(): ?array {
    $f = dirname(__DIR__) . '/' . CARVER['server']['secretsFile'];
    $cfg = is_readable($f) ? (include $f) : null;
    return is_array($cfg) && !empty($cfg['square_token']) && !empty($cfg['square_location']) ? $cfg : null;
}

/** Private folder next to public_html for orders, codes and logs (survives deploys). */
function private_dir(): ?string {
    $dirName = CARVER['server']['requestsDir'];
    $base = is_writable(dirname(__DIR__)) ? dirname(__DIR__) . '/' . $dirName : __DIR__ . '/.' . $dirName;
    if (!is_dir($base)) @mkdir($base, 0700, true);
    if (!is_dir($base) || !is_writable($base)) return null;
    if (strpos($base, __DIR__ . '/') === 0 && !is_file($base . '/.htaccess')) @file_put_contents($base . '/.htaccess', "Require all denied\n");
    return $base;
}

// ---------- Sending email ----------
// PHP mail() on Hostinger is filed as spam. With server.smtpUser set (a real mailbox, e.g. hello@sawdustsites.com) and
// its password in the server-only file server.smtpPasswordFile (a path under the hosting account's domains/ folder,
// e.g. "sawdustsites.com/sawdust-mail.txt", holding only the password), emails go through that mailbox over SMTP
// (SSL, AUTH LOGIN), which the mail host signs. Without it, or when SMTP fails, mail() is used as before and the
// reason is noted (never the password) in <requestsDir>/mail-errors.txt.

const SMTP_HOST = 'smtp.hostinger.com';
const SMTP_PORT = 465;

/**
 * Sends one email: $to is one address or a comma-separated list, $headers are "Name: value" lines (From, Reply-To,
 * Bcc, MIME-Version, Content-Type...). The From display name is kept; over SMTP its address becomes server.smtpUser.
 * Returns true when it was handed to the mail server.
 */
function site_mail(string $to, string $subject, string $body, array $headers): bool {
    $user = trim((string)(CARVER['server']['smtpUser'] ?? ''));
    if ($user !== '') {
        $pass = smtp_password();
        if ($pass === '') {
            mail_error_log('no SMTP password file, sent with mail() instead');
        } else {
            $err = smtp_send_mail($user, $pass, $to, $subject, $body, $headers);
            if ($err === '') return true;
            // A server answer can't hold the password, but strip it anyway in case one ever echoes a line back.
            mail_error_log('SMTP failed, sent with mail() instead: ' . str_replace([$pass, base64_encode($pass)], '***', $err));
        }
    }
    return site_php_mail($to, $subject, $body, implode("\r\n", $headers), '-f' . SITE_FROM_EMAIL);
}

/** The mailbox password from domains/<server.smtpPasswordFile> (this file is in domains/<domain>/public_html/). '' if none. */
function smtp_password(): string {
    $rel = (string)(CARVER['server']['smtpPasswordFile'] ?? '');
    if ($rel === '' || $rel[0] === '/' || strpos($rel, '..') !== false || strpos($rel, '\\') !== false) return '';
    $file = dirname(dirname(__DIR__)) . '/' . $rel;
    return is_file($file) && is_readable($file) ? trim((string)@file_get_contents($file)) : '';
}

/** One short line (no secrets) in <requestsDir>/mail-errors.txt. */
function mail_error_log(string $what): void {
    $dir = private_dir();
    if ($dir !== null) @file_put_contents("$dir/mail-errors.txt", date('c') . ' ' . trim(preg_replace('/\s+/', ' ', $what)) . "\n", FILE_APPEND | LOCK_EX);
}

/** "A <a@x.com>, b@y.com" -> ['a@x.com', 'b@y.com']. */
function mail_addresses(string $list): array {
    $out = [];
    foreach (explode(',', $list) as $part) {
        $a = preg_match('/<([^<>]+)>/', $part, $m) ? $m[1] : $part;
        $a = trim($a);
        if ($a !== '' && !preg_match('/[\s<>]/', $a)) $out[] = $a;
    }
    return $out;
}

if (!function_exists('site_php_mail')) {
    /** PHP's own mail(), as the scripts used before SMTP. (Tests define their own before loading this file.) */
    function site_php_mail(string $to, string $subject, string $body, string $headers, string $params): bool {
        return @mail($to, $subject, $body, $headers, $params);
    }
}

if (!function_exists('site_smtp_open')) {
    /**
     * Opens the SMTP connection: ['write' => fn(string), 'line' => fn(): string|false, 'close' => fn()] or an error
     * string. Everything SMTP says goes through here, so tests define their own (php-wasm has no network).
     */
    function site_smtp_open(string $host, int $port) {
        $fp = @stream_socket_client("ssl://$host:$port", $errno, $errstr, 15);
        if (!$fp) return "connect: $errstr";
        stream_set_timeout($fp, 15);
        return [
            'write' => function (string $s) use ($fp) { fwrite($fp, $s); },
            'line' => function () use ($fp) { return fgets($fp, 1000); },
            'close' => function () use ($fp) { fclose($fp); },
        ];
    }
}

/**
 * Minimal SMTP over SSL with AUTH LOGIN (as sawdustsites.com's signup.php). Returns '' on success or a short error
 * (only the server's answer, never what was sent). Bcc addresses get the mail but the Bcc line is not sent.
 */
function smtp_send_mail(string $user, string $pass, string $to, string $subject, string $body, array $headers): string {
    $rcpt = mail_addresses($to);
    $out = [];
    $fromName = SITE_NAME . ' website';
    foreach ($headers as $h) {
        $h = str_replace(["\r", "\n"], '', $h);
        if (preg_match('/^Bcc:(.*)$/i', $h, $m)) { $rcpt = array_merge($rcpt, mail_addresses($m[1])); continue; }
        if (preg_match('/^From:(.*)$/i', $h, $m)) {
            $name = trim(preg_replace('/<[^>]*>/', '', $m[1]), " \t\"");
            if ($name !== '' && strpos($name, '@') === false) $fromName = $name;
            continue;
        }
        if (preg_match('/^(To|Subject|Date|Message-ID):/i', $h)) continue; // set below
        $out[] = $h;
    }
    $rcpt = array_values(array_unique($rcpt));
    if (!$rcpt) return 'no recipient';
    $has = function (string $name) use ($out): bool {
        foreach ($out as $h) if (stripos($h, "$name:") === 0) return true;
        return false;
    };
    // Normalise line ends to CRLF; a line over SMTP's 998-byte limit in a plain (not multipart) email is sent quoted-printable.
    $body = str_replace("\n", "\r\n", str_replace(["\r\n", "\r"], "\n", $body));
    $multipart = false;
    foreach ($out as $h) if (preg_match('/^Content-Type:\s*multipart\//i', $h)) $multipart = true;
    if (!$has('Content-Transfer-Encoding')) {
        $long = (bool)preg_match('/[^\r\n]{999}/', $body);
        if ($long && !$multipart) {
            $body = quoted_printable_encode($body);
            $out[] = 'Content-Transfer-Encoding: quoted-printable';
        } else {
            $out[] = 'Content-Transfer-Encoding: 8bit';
        }
    }
    if (!$has('MIME-Version')) array_unshift($out, 'MIME-Version: 1.0');
    $domain = substr(strrchr($user, '@') ?: '@localhost', 1);
    $lines = array_merge([
        'From: ' . str_replace(['"', '<', '>'], '', $fromName) . " <$user>",
        'To: ' . str_replace(["\r", "\n"], '', $to),
        'Subject: ' . str_replace(["\r", "\n"], '', $subject),
        'Date: ' . date('r'),
        'Message-ID: <' . bin2hex(random_bytes(12)) . "@$domain>",
    ], $out);
    // Dot-stuffing: a line starting with "." gets one more, so it can't end the message early.
    $data = implode("\r\n", $lines) . "\r\n\r\n" . preg_replace('/^\./m', '..', $body);
    if (substr($data, -2) !== "\r\n") $data .= "\r\n";

    $io = site_smtp_open(SMTP_HOST, SMTP_PORT);
    if (!is_array($io)) return (string)$io;
    $read = function () use ($io): string {
        $all = '';
        while (($line = ($io['line'])()) !== false && $line !== '') {
            $all .= $line;
            if (strlen($line) < 4 || $line[3] !== '-') break; // "250-..." means more lines follow
        }
        return $all;
    };
    $step = function (string $send, string $expect, string $label) use ($io, $read): string {
        ($io['write'])($send . "\r\n");
        $r = $read();
        return strpos($r, $expect) === 0 ? '' : "$label: " . trim(substr($r, 0, 120));
    };
    $r = $read();
    if (strpos($r, '220') !== 0) { ($io['close'])(); return 'greeting: ' . trim(substr($r, 0, 120)); }
    $steps = [
        ['EHLO ' . (CARVER['domain'] ?? 'localhost'), '250', 'ehlo'],
        ['AUTH LOGIN', '334', 'auth'],
        [base64_encode($user), '334', 'user'],
        [base64_encode($pass), '235', 'login'],
        ["MAIL FROM:<$user>", '250', 'from'],
    ];
    foreach ($rcpt as $a) $steps[] = ["RCPT TO:<$a>", '250', 'rcpt'];
    $steps[] = ['DATA', '354', 'data'];
    $steps[] = [$data . '.', '250', 'send'];
    foreach ($steps as [$send, $expect, $label]) {
        $e = $step($send, $expect, $label);
        if ($e !== '') { ($io['close'])(); return $e; }
    }
    ($io['write'])("QUIT\r\n");
    ($io['close'])();
    return '';
}

/** Square API call. $body null = GET, otherwise POST (or $method, e.g. PUT). Throws with Square's reason on failure. */
function square_call(array $cfg, string $path, ?array $body, ?string $method = null): array {
    $base = ($cfg['square_env'] ?? 'production') === 'sandbox' ? 'https://connect.squareupsandbox.com' : 'https://connect.squareup.com';
    $ch = curl_init($base . $path);
    $send = $body === null ? [CURLOPT_HTTPGET => true] : [CURLOPT_POST => true, CURLOPT_POSTFIELDS => json_encode($body, JSON_UNESCAPED_SLASHES)];
    if ($method) $send[CURLOPT_CUSTOMREQUEST] = $method;
    curl_setopt_array($ch, $send + [
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_CONNECTTIMEOUT => 6,
        CURLOPT_TIMEOUT => 20,
        // No Square-Version header: Square then uses the version set on the app in the Developer Dashboard.
        CURLOPT_HTTPHEADER => ['Authorization: Bearer ' . $cfg['square_token'], 'Content-Type: application/json', 'Accept: application/json'],
    ]);
    $raw = curl_exec($ch);
    $code = (int)curl_getinfo($ch, CURLINFO_RESPONSE_CODE);
    curl_close($ch);
    $json = is_string($raw) ? json_decode($raw, true) : null;
    if ($code < 200 || $code >= 300 || !is_array($json)) {
        $detail = is_array($json) && isset($json['errors'][0]) ? ($json['errors'][0]['code'] ?? '') . ' ' . ($json['errors'][0]['detail'] ?? '') : (is_string($raw) ? substr($raw, 0, 300) : 'no response');
        throw new RuntimeException("Square $path failed ($code): " . trim($detail));
    }
    return $json;
}

/** Reuses the Square customer with this email (keeps the carver's customer list clean) or creates one. Returns the customer id. */
function square_customer(array $cfg, string $key, string $name, string $email, string $phone): string {
    $found = square_call($cfg, '/v2/customers/search', ['query' => ['filter' => ['email_address' => ['exact' => $email]]], 'limit' => 1]);
    if (!empty($found['customers'][0]['id'])) return $found['customers'][0]['id'];
    $parts = preg_split('/\s+/', $name, 2);
    $customer = ['idempotency_key' => "$key-customer", 'given_name' => $parts[0], 'email_address' => $email, 'reference_id' => 'website'];
    if (!empty($parts[1])) $customer['family_name'] = $parts[1];
    if ($phone !== '') $customer['phone_number'] = $phone;
    try {
        $created = square_call($cfg, '/v2/customers', $customer);
    } catch (RuntimeException $e) {
        // A phone number Square doesn't accept shouldn't stop the order.
        unset($customer['phone_number']);
        $customer['idempotency_key'] = "$key-customer2";
        $created = square_call($cfg, '/v2/customers', $customer);
    }
    return $created['customer']['id'];
}

/**
 * Creates the order + a published invoice: DEPOSIT due today, BALANCE due in $balanceDays, emailed by Square.
 * $lines: [['name' => ..., 'cents' => ..., 'qty' => 1, 'note' => ...]]. $discount: ['name' => ..., 'cents' => ...] or null.
 * $shipment: Square fulfillment recipient (display_name, email_address, phone_number, address) or null. It puts the
 * shipping address on the Square order so shipping-label tools that import Square orders can read it. If Square refuses an invoice
 * on an order with a shipment, the order is cancelled and redone without it, and the invoice comes back with
 * '_shipment_dropped' => Square's reason (the address is still in the description and the owner's email).
 * Returns the published invoice.
 */
function square_deposit_invoice(array $cfg, string $key, string $customerId, array $lines, ?array $discount, int $depositCents, int $balanceDays, string $title, string $description, string $reminder, ?array $shipment = null): array {
    if ($shipment === null) return square_deposit_invoice_try($cfg, $key, $customerId, $lines, $discount, $depositCents, $balanceDays, $title, $description, $reminder, null);
    try {
        return square_deposit_invoice_try($cfg, $key, $customerId, $lines, $discount, $depositCents, $balanceDays, $title, $description, $reminder, $shipment);
    } catch (RuntimeException $e) {
        if (!empty($GLOBALS['lcc_last_order_id'])) {
            try {
                $o = square_call($cfg, '/v2/orders/' . rawurlencode($GLOBALS['lcc_last_order_id']), null);
                square_call($cfg, '/v2/orders/' . rawurlencode($GLOBALS['lcc_last_order_id']), ['order' => ['version' => $o['order']['version'], 'state' => 'CANCELED'], 'idempotency_key' => "$key-cancel"], 'PUT');
            } catch (Throwable $ignored) {
            }
        }
        $inv = square_deposit_invoice_try($cfg, "$key-b", $customerId, $lines, $discount, $depositCents, $balanceDays, $title, $description, $reminder, null);
        $inv['_shipment_dropped'] = $e->getMessage();
        return $inv;
    }
}

function square_deposit_invoice_try(array $cfg, string $key, string $customerId, array $lines, ?array $discount, int $depositCents, int $balanceDays, string $title, string $description, string $reminder, ?array $shipment): array {
    $GLOBALS['lcc_last_order_id'] = null;
    $lineItems = [];
    foreach ($lines as $l) {
        $li = ['name' => mb_substr($l['name'], 0, 500), 'quantity' => (string)($l['qty'] ?? 1), 'base_price_money' => ['amount' => $l['cents'], 'currency' => 'USD']];
        if (!empty($l['note'])) $li['note'] = mb_substr($l['note'], 0, 2000);
        $lineItems[] = $li;
    }
    $order = ['location_id' => $cfg['square_location'], 'customer_id' => $customerId, 'reference_id' => $key, 'line_items' => $lineItems];
    // $discount: one ['name', 'cents'] (a code) or a list of them (carving set discounts + a code).
    $discountList = $discount === null ? [] : (isset($discount['cents']) ? [$discount] : array_values($discount));
    foreach ($discountList as $n => $one) {
        if ($one['cents'] <= 0) continue;
        $order['discounts'][] = ['uid' => $n === 0 && count($discountList) === 1 ? 'thanks-code' : "discount-$n", 'name' => mb_substr($one['name'], 0, 255), 'amount_money' => ['amount' => $one['cents'], 'currency' => 'USD'], 'scope' => 'ORDER'];
    }
    if ($shipment) {
        $order['fulfillments'] = [['type' => 'SHIPMENT', 'state' => 'PROPOSED', 'shipment_details' => ['recipient' => array_filter($shipment, fn($v) => $v !== null && $v !== '')]]];
    }
    $created = square_call($cfg, '/v2/orders', ['idempotency_key' => "$key-order", 'order' => $order]);
    $GLOBALS['lcc_last_order_id'] = $created['order']['id'];
    // Due dates are read in the Square location's time zone (square_timezone in the secrets file, else the config's time zone).
    $tz = new DateTimeZone($cfg['square_timezone'] ?? site_timezone());
    $today = (new DateTime('now', $tz))->format('Y-m-d');
    $balanceDue = (new DateTime("+$balanceDays days", $tz))->format('Y-m-d');
    $invoice = square_call($cfg, '/v2/invoices', [
        'idempotency_key' => "$key-invoice",
        'invoice' => [
            'location_id' => $cfg['square_location'],
            'order_id' => $created['order']['id'],
            'primary_recipient' => ['customer_id' => $customerId],
            'delivery_method' => 'EMAIL',
            'title' => mb_substr($title, 0, 255),
            'description' => mb_substr($description, 0, 65536),
            // A gift certificate can cover the whole deposit: then the invoice only asks for the rest at pickup.
            'payment_requests' => $depositCents > 0 ? [
                ['request_type' => 'DEPOSIT', 'due_date' => $today, 'fixed_amount_requested_money' => ['amount' => $depositCents, 'currency' => 'USD'],
                 'reminders' => [['relative_scheduled_days' => 1, 'message' => $reminder]]],
                ['request_type' => 'BALANCE', 'due_date' => $balanceDue],
            ] : [
                ['request_type' => 'BALANCE', 'due_date' => $balanceDue],
            ],
            'accepted_payment_methods' => ['card' => true, 'square_gift_card' => false, 'bank_account' => false, 'buy_now_pay_later' => false, 'cash_app_pay' => true],
        ],
    ]);
    $published = square_call($cfg, '/v2/invoices/' . rawurlencode($invoice['invoice']['id']) . '/publish', [
        'idempotency_key' => "$key-publish",
        'version' => $invoice['invoice']['version'] ?? 0,
    ]);
    return $published['invoice'];
}

/** Marks a thank-you code used for this order, in one locked step. False if unknown or already used. */
function use_thanks_code(string $dir, string $code, string $orderId, string $email): bool {
    return with_codes($dir, function (array &$codes) use ($code, $orderId, $email) {
        if (!isset($codes[$code]) || !empty($codes[$code]['used'])) return false;
        $codes[$code]['used'] = ['order' => $orderId, 'email' => $email, 'at' => date('c')];
        return true;
    });
}

// ---------- Thank-you codes ($5 off the next order, one use each) ----------
// Stored in <requestsDir>/thanks-codes.json: { "THANKS-AB3K9Q": {email, name, invoice, created, used} }

function codes_file(string $dir): string {
    return $dir . '/thanks-codes.json';
}

/** Runs $fn(&$codes) with the codes file locked, then saves. Returns what $fn returns. */
function with_codes(string $dir, callable $fn) {
    return with_json(codes_file($dir), $fn);
}

/** Runs $fn(&$data) on a JSON file with an exclusive lock, then saves it. Returns what $fn returns. */
function with_json(string $file, callable $fn) {
    $fh = fopen($file, 'c+');
    if (!$fh) throw new RuntimeException('Could not open ' . basename($file));
    flock($fh, LOCK_EX);
    $raw = stream_get_contents($fh);
    $codes = $raw ? (json_decode($raw, true) ?: []) : [];
    $result = $fn($codes);
    ftruncate($fh, 0);
    rewind($fh);
    fwrite($fh, json_encode($codes, JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES));
    fflush($fh);
    flock($fh, LOCK_UN);
    fclose($fh);
    return $result;
}

/** "thanks-ab3k9q", "GIFT ab3k9q" -> "THANKS-AB3K9Q" / "GIFT-AB3K9Q". A bare code is treated as a thank-you code. */
function normalize_code(string $code): string {
    $c = strtoupper(preg_replace('/[^A-Za-z0-9]/', '', $code));
    if ($c === '') return '';
    if (strpos($c, 'GIFT') === 0) return GIFT_CODE_PREFIX . substr($c, 4);
    if (strpos($c, 'THANKS') === 0) $c = substr($c, 6);
    return $c === '' ? '' : THANKS_CODE_PREFIX . $c;
}

function new_code(array $codes, string $prefix = THANKS_CODE_PREFIX): string {
    $alphabet = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // no 0/O, 1/I/L
    do {
        $c = '';
        for ($i = 0; $i < 6; $i++) $c .= $alphabet[random_int(0, strlen($alphabet) - 1)];
        $c = $prefix . $c;
    } while (isset($codes[$c]));
    return $c;
}

// ---------- Gift certificates (bought on /gift/, paid by Square invoice, issued by thanks.php) ----------
// <requestsDir>/gift-codes.json: { "GIFT-AB3K9Q": {value, remaining, to, from, buyerEmail, invoice, created, uses: [...] } }
// <requestsDir>/gift-pending.json: { "<square invoice id>": {id, amount, to, from, message, buyerEmail, recipientEmail, ...} }
// A certificate never expires and can be used over several orders until its value is used up.

const GIFT_CODE_PREFIX = 'GIFT-';
function gift_codes_file(string $dir): string { return $dir . '/gift-codes.json'; }
function gift_pending_file(string $dir): string { return $dir . '/gift-pending.json'; }

/** What a code is worth right now, without using it: ['kind' => 'thanks'|'gift', 'cents' => n] or null. */
function code_value(string $dir, string $code): ?array {
    if ($code === '') return null;
    if (strpos($code, GIFT_CODE_PREFIX) === 0) {
        $all = is_readable(gift_codes_file($dir)) ? (json_decode((string)file_get_contents(gift_codes_file($dir)), true) ?: []) : [];
        $g = $all[$code] ?? null;
        return $g && $g['remaining'] > 0 ? ['kind' => 'gift', 'cents' => (int)$g['remaining']] : null;
    }
    $all = is_readable(codes_file($dir)) ? (json_decode((string)file_get_contents(codes_file($dir)), true) ?: []) : [];
    return isset($all[$code]) && empty($all[$code]['used']) ? ['kind' => 'thanks', 'cents' => THANKS_CODE_CENTS] : null;
}

/**
 * Uses a thank-you or gift code on an order worth $fullCents, in one locked step.
 * Returns ['kind', 'cents' used] or null when the code is unknown or used up. A gift certificate keeps whatever is left.
 */
function use_code(string $dir, string $code, string $orderId, string $email, int $fullCents): ?array {
    if ($code === '') return null;
    if (strpos($code, GIFT_CODE_PREFIX) === 0) {
        return with_json(gift_codes_file($dir), function (array &$all) use ($code, $orderId, $email, $fullCents) {
            $g = $all[$code] ?? null;
            if (!$g || $g['remaining'] <= 0) return null;
            $use = min((int)$g['remaining'], $fullCents);
            $all[$code]['remaining'] = (int)$g['remaining'] - $use;
            $all[$code]['uses'][] = ['order' => $orderId, 'email' => $email, 'cents' => $use, 'at' => date('c')];
            return ['kind' => 'gift', 'cents' => $use];
        });
    }
    return use_thanks_code($dir, $code, $orderId, $email) ? ['kind' => 'thanks', 'cents' => min(THANKS_CODE_CENTS, $fullCents)] : null;
}

/** Codes come off the deposit first: deposit = the deposit share (payments.depositPercent, usually half) minus the code, never below zero. */
function split_payment(int $fullCents, int $codeCents): array {
    $total = max(0, $fullCents - $codeCents);
    $deposit = max(0, intdiv($fullCents * (int)CARVER['payments']['depositPercent'], 100) - $codeCents);
    return ['total' => $total, 'deposit' => $deposit, 'balance' => $total - $deposit];
}
