# Auto Swiper for SillyTavern

Auto Swiper generates multiple new alternatives for the latest reply, one generation request at a time. Existing alternatives are kept, even if you're viewing an older swipe when you start.

## Install

Requires SillyTavern 1.19.1 or newer. Install this extension through SillyTavern's **Extensions → Install extension**, or place the extension folder in your SillyTavern installation's `public/scripts/extensions/third-party` directory and reload the page.

## Use

1. In **Extensions → Auto Swiper**, set **Default swipe count** (1–100; initially 3).
2. Enable **Ask for a swipe count each time** if you want the launcher to open a popup with the default prefilled. A count entered there applies only to that batch.
3. Open a chat with a reply that can be regenerated. Click the **Auto Swiper** fast-forward icon next to the message actions on the latest reply to start. The icon is not shown on user or system messages.

SillyTavern's swipes must be enabled. If its built-in **Auto Swipe** filter is enabled, turn it off before starting a batch so it cannot trigger additional requests. To stop a running batch, use SillyTavern's **Stop** button during generation. The batch also stops if the chat or reply changes or a swipe fails.
