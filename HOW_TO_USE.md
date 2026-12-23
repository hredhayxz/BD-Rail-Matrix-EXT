# How to Use — BD Rail Matrix

## Visual Install Walkthrough

![BD Rail Matrix Install Walkthrough](./docs/how-to-install.svg)

## Visual Usage Preview

![BD Rail Matrix Usage Preview](./docs/how-to-use.svg)

---

## English Guide

### Installation

1. Open [GitHub Releases](https://github.com/hredhayxz/BD-Rail-Matrix-EXT/releases) and download the **built** archive for your browser (**do NOT download `Source code (zip)`**):
   - **Chrome / Edge / Brave (Chromium)**: `bd-rail-matrix-chrome-edge-brave-v0.0.1.zip`
   - **Firefox**: `bd-rail-matrix-firefox-v0.0.1.zip`
2. **Chrome / Edge / Brave** (click the copy icon on the code block):
   - Extract the downloaded zip file.
   - Open your extensions page and enable **Developer mode**:

```text
chrome://extensions
```

```text
edge://extensions
```

```text
brave://extensions
```

- Click **Load unpacked** and select the extracted folder.

3. **Firefox**:
   - Open the temporary add-on page:

```text
about:debugging#/runtime/this-firefox
```

- Click **Load Temporary Add-on...** and select `bd-rail-matrix-firefox-v0.0.1.zip` (or `dist-firefox/manifest.json`).

### Usage

1. Open [https://eticket.railway.gov.bd/](https://eticket.railway.gov.bd/) and sign in to your account. Keep the tab open.
2. Click the **BD Rail Matrix** icon in the browser toolbar, confirm **Connected**, and click **Open Matrix Dashboard**.
3. Select a train. Station routes and running days sync automatically from the live API.
4. Choose **From** and **To** stations to scan only the required corridor and reduce API calls.
5. Open the date picker and choose a valid date within the **10-day advance booking window**. Off days are marked `OFF` and disabled.
6. Click **Scan Matrix**. Requests are sent sequentially with safe pacing to avoid rate limits.
7. Switch between available seat classes using the filter pills (cached results update immediately without extra requests).
8. Click any forward route cell to inspect 2-leg split-ticket options and direct booking links on `eticket.railway.gov.bd`.
9. Use **Export CSV** or **Copy Matrix** to save or share the table.

### Matrix Cell Legend

- **Green**: 10 or more available seats
- **Amber**: 1 to 9 seats remaining
- **Red**: 0 seats (sold out)
- **Dash (`—`)**: Valid forward pair with no ticket allocation returned by the API
- **Cross (`✕`)**: Invalid route (same station or reverse direction)

---

## বাংলা নির্দেশিকা

### ইনস্টলেশন

1. [GitHub Releases](https://github.com/hredhayxz/BD-Rail-Matrix-EXT/releases) থেকে আপনার ব্রাউজারের ফাইলটি ডাউনলোড করুন:
   - **Chrome / Edge / Brave (Chromium)**: `bd-rail-matrix-chrome-edge-brave-v0.0.1.zip`
   - **Firefox**: `bd-rail-matrix-firefox-v0.0.1.zip`
2. **Chrome / Edge / Brave**:
   - ডাউনলোড করা zip ফাইলটি এক্সট্রাক্ট করুন।
   - `chrome://extensions` (বা `edge://extensions`) ওপেন করে **Developer mode** চালু করুন।
   - **Load unpacked** ক্লিক করে এক্সট্রাক্ট করা ফোল্ডারটি সিলেক্ট করুন।
3. **Firefox**:
   - `about:debugging#/runtime/this-firefox` ওপেন করুন।
   - **Load Temporary Add-on...** ক্লিক করে `bd-rail-matrix-firefox-v0.0.1.zip` (বা `dist-firefox/manifest.json`) সিলেক্ট করুন।

### ব্যবহারের নিয়ম

1. [https://eticket.railway.gov.bd/](https://eticket.railway.gov.bd/) ওপেন করে লগইন করুন এবং ট্যাবটি খোলা রাখুন।
2. ব্রাউজার টুলবার থেকে **BD Rail Matrix** আইকনে ক্লিক করে **Connected** স্ট্যাটাস নিশ্চিত করুন এবং **Open Matrix Dashboard** বাটনে ক্লিক করুন।
3. ট্রেন সিলেক্ট করুন। স্টেশন রুট এবং চলাচলের দিন API থেকে অটোমেটিক লোড হবে।
4. শুধু প্রয়োজনীয় **From** এবং **To** স্টেশন বেছে নিলে অপ্রয়োজনীয় API কল কমে যাবে।
5. ক্যালেন্ডার থেকে আজ থেকে সর্বোচ্চ **১০ দিনের** মধ্যে একটি রানিং তারিখ বেছে নিন। অফ-ডে তারিখগুলো `OFF` এবং disabled থাকে।
6. **Scan Matrix** বাটনে ক্লিক করুন। রেট-লিমিট এড়াতে রিকোয়েস্ট ধীরে ও নিরাপদে পাঠানো হয়।
7. স্ক্যান শেষ হলে ক্লাস পিল পরিবর্তন করে নতুন কোনো API কল ছাড়াই অন্য ক্লাসের সিট দেখতে পারবেন।
8. যেকোনো সেলে ক্লিক করলে 2-leg split-ticket বিকল্প এবং অফিসিয়াল বুকিং লিংক দেখাবে।
9. প্রয়োজনে **Export CSV** বা **Copy Matrix** ব্যবহার করুন।

### ম্যাট্রিক্স চিহ্নের অর্থ

- **সবুজ**: ১০ বা তার বেশি সিট খালি
- **হলুদ**: ১ থেকে ৯টি সিট খালি
- **লাল**: ০ সিট (Sold Out)
- **ড্যাশ (`—`)**: বৈধ রুট, কিন্তু API-তে টিকিট বরাদ্দ পাওয়া যায়নি
- **ক্রস (`✕`)**: অসম্ভব রুট (একই স্টেশন বা উল্টো দিক)
