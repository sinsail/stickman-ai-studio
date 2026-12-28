# Uploading to YouTube, Facebook, Instagram and TikTok

The studio can send a finished video to your own channels. This is optional.

For each account you choose when it gets your videos:

- **Only when I press Upload.** This is how every account starts.
- **Private** (a draft on Facebook and TikTok) or **Public, after I approve**.
- **Private** (or a draft) or **Public, without approval**. The video goes out as soon as it is finished. With "public", it is online before you have seen it.

| Platform | What arrives | Without approval | Limits |
| --- | --- | --- | --- |
| YouTube | Private, unlisted or public | Yes | Thumbnails need a channel with a verified phone number |
| Facebook | A draft on your Page, or public | Yes | Pages only, not personal profiles |
| Instagram | A public Reel. Instagram takes no drafts | Yes | Professional accounts linked to a Page. 15 minutes at most |
| TikTok | A draft in your TikTok inbox | Only the draft | You add the text and post it in the app. 10 minutes at most |

Even without approval, a video waits for you when some of its checks failed, when the fact check found something wrong, or when its facts were never compared with the sources. Statements that are only "not proven" do not stop it. Each account gets a video once by itself. If you change the video later, send the new version with the Upload button.

The checks are made by Claude and by software, and they miss things. Using "public" without approval means that a mistake is online before you can catch it. YouTube also limits earnings for channels that post mass-produced videos without a person's own input.

## How connecting works

Each platform wants you to make a small "app" on its website first. That gives you two keys. You do this once for each platform, and it is free. Then you can connect as many channels as you like.

1. Run `npm start` and open **Setup**. Scroll to **Upload to your channels**.
2. Open a platform and copy the redirect address it shows.
3. Make the app on the platform's website (steps below) and paste its two keys into Setup.
4. Press **Connect an account** and sign in on the platform's own page. The studio never sees your password.

The keys are saved in `.env`. The sign-ins are saved in `my-style/accounts.json`. Neither is ever committed to Git. Do not share these files: anyone who has them can upload to your channels.

The websites below change their menus now and then, so a button may have a slightly different name.

## YouTube

1. Open the [Google Cloud Console](https://console.cloud.google.com/) and make a new project.
2. Under **APIs & Services > Library**, find **YouTube Data API v3** and enable it.
3. Under **OAuth consent screen**, choose **External** and fill in the app name and your email address.
4. Press **Publish app**. If you leave it on "Testing", Google ends your sign-in every 7 days.
5. Under **Credentials**, choose **Create credentials > OAuth client ID > Web application**. Add the redirect address from Setup.
6. Copy the client ID and the client secret into Setup.

When you connect, Google warns that it has not verified the app. That is expected, because the app is your own. Choose **Advanced**, then continue.

For a second channel, press **Connect an account** again and choose the other channel.

## Facebook and Instagram

You need a Facebook Page. For Instagram you also need a professional account (business or creator) that is linked to that Page.

1. Open [Meta for Developers](https://developers.facebook.com/apps/) and create an app that can manage a Page and Instagram content.
2. Add **Facebook Login** to it. If the app asks for redirect addresses, add the one from Setup.
3. Under **App settings > Basic**, copy the App ID and App secret into Setup.
4. Connect with the Facebook account that made the app, and allow every Page and Instagram account you want to use.

You do not need Meta's app review as long as only people with a role on the app use it. If your app uses "Facebook Login for Business", put its configuration ID in `.env` as `META_LOGIN_CONFIG_ID`.

Long Facebook videos stop working when the sign-in is about 60 days old. Connect again then.

## TikTok

1. Open [TikTok for Developers](https://developers.tiktok.com/) and make an app for **Desktop**.
2. Add **Login Kit** and **Content Posting API**, and add the redirect address from Setup.
3. Ask for the permissions `user.info.basic` and `video.upload`.
4. Make a **Sandbox** for the app, and add your own TikTok account as a target user. This lets you try it without a review.
5. Copy the client key and client secret of the sandbox into Setup.

TikTok's rules say that a tool only for your own accounts is not accepted for posting straight to a profile. That is why the studio sends drafts, which you post yourself. TikTok may still refuse a review of an app like this.

## Uploading a video

To send one yourself: open the video, approve it, then go to **Publish > Upload**. Choose who can see it, tick the accounts, and press **Upload**.

In the terminal:

```bash
npm run upload
```

```bash
npm run upload -- --to youtube --see private
```

A video is not sent twice to the same account unless you ask for it.

## What has been tested

The uploads are tested against a stand-in for each platform on this computer, which follows the platforms' documentation. That covers broken connections, ended sign-ins and files that arrive in parts. They have **not** been tried with real accounts, because that needs your keys. Try each platform once with a short, private video first.
