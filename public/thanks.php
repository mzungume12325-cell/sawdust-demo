<?php
// Runs every 10 minutes from a Hostinger cron job (command line only). Two jobs: (1) issue gift certificate codes once a
// gift invoice is paid (see gift-order.php); (2) thank-you email after a sign or carving is paid in full (picked up, or paid
// before shipping). Opening it in a browser gives "not found".
//
// A website invoice (title "Chainsaw sign: ..." or "Chainsaw carving: ...") that turned fully PAID = the customer paid the balance
// at pickup (or the owner tapped "Mark as paid"). For each one, once: make a one-use code (payments.thanksCodeDollars off),
// email the customer a thank-you with the code and a link to the owner's Google reviews (links.googleReviews; left out
// when empty), Bcc the owner.
// The code does NOT depend on leaving a review: Google's rules forbid rewarding reviews.
//
// Usage: php thanks.php            send for new pickups
//        php thanks.php --dry-run  only print what it would send

if (PHP_SAPI !== 'cli') {
    http_response_code(404);
    exit;
}
require __DIR__ . '/site-common.php';
date_default_timezone_set(site_timezone());

// Business details for the emails (carver.config.json).
$emailName = CARVER['business']['emailName'] ?: SITE_NAME;                   // how emails are signed
$place = CARVER['location']['label'];                                         // "Town, State name"
$placeShort = CARVER['location']['town'] . ' ' . CARVER['location']['state']; // "Town ST"
// Where codes are typed in: the Signs page only when it is turned on.
$orderLines = feature_on('signs')
    ? ['pick a sign at ' . SITE_URL . '/signs/ or a carving at', SITE_URL . '/custom/']
    : ['pick a carving at', SITE_URL . '/custom/'];

const LOOKBACK_DAYS = 14;   // ignore invoices last changed before this (never email about old pickups)
const TITLES = ['Chainsaw sign: ' => 'sign', 'Chainsaw carving: ' => 'carving'];

$dry = in_array('--dry-run', $argv ?? [], true);
$cfg = load_config();
$dir = private_dir();
if (!$cfg || !$dir) {
    echo date('c') . " Square not set up or private folder missing\n";
    exit(0);
}
$sentFile = $dir . '/thanks-sent.json';
$sent = is_readable($sentFile) ? (json_decode((string)file_get_contents($sentFile), true) ?: []) : [];
$log = fn(string $m) => @file_put_contents($dir . '/thanks-log.txt', date('c') . " $m\n", FILE_APPEND);

try {
    $res = square_call($cfg, '/v2/invoices/search', [
        'query' => [
            'filter' => ['location_ids' => [$cfg['square_location']]],
            'sort' => ['field' => 'INVOICE_SORT_DATE', 'order' => 'DESC'],
        ],
        'limit' => 100,
    ]);
} catch (Throwable $e) {
    $log('Square search failed: ' . $e->getMessage());
    echo $e->getMessage() . "\n";
    exit(1);
}

// ---------- Gift certificates: issue the code once the invoice is paid ----------
$gifts = 0;
$pending = is_readable(gift_pending_file($dir)) ? (json_decode((string)file_get_contents(gift_pending_file($dir)), true) ?: []) : [];
foreach ($res['invoices'] ?? [] as $inv) {
    $g = $pending[$inv['id'] ?? ''] ?? null;
    if (!$g || !empty($g['code']) || ($inv['status'] ?? '') !== 'PAID') continue;
    if ($dry) { echo "would issue gift {$g['id']} " . money($g['amount']) . " for {$g['to']}\n"; continue; }
    $code = with_json(gift_codes_file($dir), function (array &$all) use ($g, $inv) {
        $c = new_code($all, GIFT_CODE_PREFIX);
        $all[$c] = ['value' => $g['amount'], 'remaining' => $g['amount'], 'to' => $g['to'], 'from' => $g['from'], 'buyerEmail' => $g['buyerEmail'],
            'giftId' => $g['id'], 'invoice' => $inv['id'], 'created' => date('c'), 'uses' => []];
        return $c;
    });
    $body = implode("\n", [
        'GIFT CERTIFICATE · ' . SITE_NAME,
        '',
        "For: {$g['to']}",
        "From: {$g['from']}",
        $g['message'] !== '' ? "Message: {$g['message']}" : '',
        '',
        'Value: ' . money($g['amount']) . ' toward any chainsaw-carved ' . goods_word(),
        '',
        "    Code: $code",
        '',
        'How to use it: ' . $orderLines[0],
        $orderLines[1] . ' and type the code in the "Thank-you or gift code" box.',
        'It can also be used in person (show this email), never expires, and whatever is left over stays',
        'on the code for next time.',
        '',
        'Questions? Call or text ' . SITE_OWNER . ' at ' . SITE_PHONE . '.',
        "$emailName, $place",
    ]);
    $body = preg_replace("/\n{3,}/", "\n\n", $body) . "\n";
    $headers = ["From: $emailName <" . SITE_FROM_EMAIL . '>', 'Reply-To: ' . SITE_TO_EMAIL, 'Bcc: ' . SITE_TO_EMAIL, 'MIME-Version: 1.0', 'Content-Type: text/plain; charset=UTF-8'];
    $subject = '=?UTF-8?B?' . base64_encode('Gift certificate for ' . $g['to'] . ': ' . money($g['amount'])) . '?=';
    $toList = $g['buyerEmail'] . ($g['recipientEmail'] ? ', ' . $g['recipientEmail'] : '');
    $ok = site_mail($toList, $subject, $body, $headers);
    with_json(gift_pending_file($dir), function (array &$p) use ($inv, $code, $ok) {
        $p[$inv['id']]['code'] = $code;
        $p[$inv['id']]['issued'] = date('c');
        $p[$inv['id']]['emailed'] = $ok;
    });
    $log("gift {$g['id']} " . money($g['amount']) . " for {$g['to']}: $code " . ($ok ? 'emailed' : 'EMAIL FAILED') . " to $toList");
    $gifts++;
}

$cutoff = time() - LOOKBACK_DAYS * 86400;
$count = 0;
foreach ($res['invoices'] ?? [] as $inv) {
    $id = $inv['id'] ?? '';
    $title = $inv['title'] ?? '';
    $to = $inv['primary_recipient']['email_address'] ?? '';
    if ($id === '' || isset($sent[$id])) continue;
    if (($inv['status'] ?? '') !== 'PAID') continue;
    $kind = null;
    foreach (TITLES as $prefix => $k) if (strpos($title, $prefix) === 0) { $kind = $k; $wording = substr($title, strlen($prefix)); }
    if ($kind === null) continue;
    if (strtotime($inv['updated_at'] ?? '') < $cutoff) continue;
    if (!filter_var($to, FILTER_VALIDATE_EMAIL) || strcasecmp($to, SITE_TO_EMAIL) === 0) continue; // skip the owner's own tests

    $first = trim($inv['primary_recipient']['given_name'] ?? '');
    if ($dry) {
        echo "would thank $to for \"$wording\" (invoice " . ($inv['invoice_number'] ?? $id) . ")\n";
        continue;
    }

    $code = with_codes($dir, function (array &$codes) use ($to, $first, $id) {
        $c = new_code($codes);
        $codes[$c] = ['email' => $to, 'name' => $first, 'invoice' => $id, 'created' => date('c'), 'used' => null];
        return $c;
    });

    $body = implode("\n", [
        'Hi' . ($first !== '' ? " $first" : '') . ',',
        '',
        "Thank you for your $kind (\"$wording\"). I hope it looks great at your place.",
        '',
        'Here is ' . money(THANKS_CODE_CENTS) . ' off your next ' . goods_word() . ', as a thank-you for being a customer:',
        '',
        "    $code",
        '',
        ...(feature_on('signs')
            ? ['Type it in the "Thank-you or gift code" box when you order at ' . SITE_URL . '/signs/ or',
               SITE_URL . '/custom/, or show this email to me in person. It works once, and you are' . ' welcome to pass it on to a friend.']
            : ['Type it in the "Thank-you or gift code" box when you order at ' . SITE_URL . '/custom/, or show this email',
               'to me in person. It works once, and you are welcome to pass it on to a friend.']),
        '',
        // The code never depends on a review (Google's rules). The review link only shows when the config has one.
        ...(SITE_GOOGLE_REVIEW_URL !== '' ? ['And if you have a minute, a Google review helps other folks around here find me:', SITE_GOOGLE_REVIEW_URL, ''] : []),
        'Thanks again,',
        SITE_OWNER,
        "$emailName, $placeShort",
        SITE_PHONE,
    ]) . "\n";
    $headers = [
        "From: $emailName <" . SITE_FROM_EMAIL . '>',
        'Reply-To: ' . SITE_TO_EMAIL,
        'Bcc: ' . SITE_TO_EMAIL,
        'MIME-Version: 1.0',
        'Content-Type: text/plain; charset=UTF-8',
    ];
    $subject = '=?UTF-8?B?' . base64_encode("Thank you for your $kind!") . '?=';
    $ok = site_mail($to, $subject, $body, $headers);
    if ($ok) {
        $sent[$id] = ['email' => $to, 'code' => $code, 'at' => date('c')];
        file_put_contents($sentFile, json_encode($sent, JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES));
        $log("thanked $to for \"$wording\" with $code");
        $count++;
    } else {
        $log("EMAIL FAILED to $to (will retry next run); code $code made");
        with_codes($dir, function (array &$codes) use ($code) { unset($codes[$code]); });
    }
}
$summary = date('c') . ($dry ? ' dry run done' : " sent $count thank-yous, $gifts gift certificates") . ' (checked ' . count($res['invoices'] ?? []) . ' invoices)';
@file_put_contents($dir . '/thanks-last-run.txt', $summary . "\n"); // heartbeat: shows the hourly job is running
echo $summary . "\n";
