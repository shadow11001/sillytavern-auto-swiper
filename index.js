import {
    chat, eventSource, event_types, getCurrentChatId, getOverswipeBehavior,
    isMessageSwipeable, isSwipingAllowed, saveSettingsDebounced, swipe,
} from '../../../../script.js';
import { OVERSWIPE_BEHAVIOR, SWIPE_DIRECTION } from '../../../constants.js';
import { extension_settings, getContext, renderExtensionTemplateAsync } from '../../../extensions.js';
import { t } from '../../../i18n.js';
import { Popup, POPUP_RESULT } from '../../../popup.js';
import { power_user } from '../../../power-user.js';

const extensionKey = 'auto-swiper';
const defaultCount = 3;
const maxCount = 100;
const title = t`Auto Swiper`;

function isValidCount(count) {
    return Number.isInteger(count) && count >= 1 && count <= maxCount;
}

function invalidCountMessage() {
    return t`Enter a whole number from 1 to ${maxCount}.`;
}

async function pickCount(count) {
    const value = await Popup.show.input(title, t`How many new swipes should be generated?`, String(count), {
        okButton: t`Start`,
        onClosing: (popup) => {
            if (popup.result !== POPUP_RESULT.AFFIRMATIVE || isValidCount(Number(popup.value))) return true;
            toastr.warning(invalidCountMessage(), title);
            return false;
        },
    });
    return value == null ? null : Number(value);
}

function getSwipeBlockReason(messageId, message) {
    if (power_user.auto_swipe) {
        return t`Turn off SillyTavern's built-in Auto Swipe before starting a batch.`;
    }
    if (getContext().onlineStatus === 'no_connection') {
        return t`Connect a generation backend before starting a swipe batch.`;
    }
    if (!message || !isSwipingAllowed() || !isMessageSwipeable(messageId, message)
        || getOverswipeBehavior(messageId, message) !== OVERSWIPE_BEHAVIOR.REGENERATE
        || !document.querySelector(`#chat > .mes[mesid="${messageId}"] .mes_text`)) {
        return t`The latest reply cannot generate a new swipe right now. Check that swipes are enabled and no generation or edit is in progress.`;
    }
    return null;
}

async function runBatch(settings) {
    const chatId = getCurrentChatId();
    const messageId = chat.length - 1;
    const message = chat[messageId];
    const initialBlock = getSwipeBlockReason(messageId, message);
    if (initialBlock) {
        toastr.warning(initialBlock, title);
        return;
    }

    let stopReason;
    let receivedSwipe = false;
    let completed = 0;
    const onChatChanged = () => { stopReason ??= t`The active chat changed.`; };
    const onGenerationStopped = () => { stopReason ??= t`Generation was stopped.`; };
    const onMessageReceived = (id, type) => {
        if (id === messageId && type === 'swipe') receivedSwipe = true;
    };

    eventSource.on(event_types.CHAT_CHANGED, onChatChanged);
    eventSource.on(event_types.GENERATION_STOPPED, onGenerationStopped);
    eventSource.on(event_types.MESSAGE_RECEIVED, onMessageReceived);

    const targetChanged = () => getCurrentChatId() !== chatId || chat.at(-1) !== message;
    let count;
    try {
        count = settings.promptCount ? await pickCount(settings.count) : settings.count;
        if (count === null) return;

        while (completed < count && !stopReason) {
            if (targetChanged()) {
                stopReason = t`The target reply changed.`;
                break;
            }
            stopReason = getSwipeBlockReason(messageId, message);
            if (stopReason) break;

            // Target the next unused slot, not the next already-saved alternative.
            const newSwipeId = Math.max(1, message.swipes?.length ?? 0);
            receivedSwipe = false;
            await swipe(null, SWIPE_DIRECTION.RIGHT, { message, forceSwipeId: newSwipeId });

            if (stopReason) break;
            if (targetChanged()) {
                stopReason = t`The target reply changed.`;
                break;
            }
            if (!receivedSwipe || typeof message.swipes?.[newSwipeId] !== 'string') {
                stopReason = t`SillyTavern did not finish generating a new swipe.`;
                break;
            }
            completed++;
        }
    } catch (error) {
        console.error('[Auto Swiper] Batch failed', error);
        stopReason ??= t`An error interrupted the swipe batch. See the browser console for details.`;
    } finally {
        eventSource.removeListener(event_types.CHAT_CHANGED, onChatChanged);
        eventSource.removeListener(event_types.GENERATION_STOPPED, onGenerationStopped);
        eventSource.removeListener(event_types.MESSAGE_RECEIVED, onMessageReceived);
    }

    if (count === undefined) {
        toastr.error(stopReason, title);
    } else if (stopReason) {
        toastr.warning(t`Completed ${completed} of ${count} swipes. ${stopReason}`, title);
    } else {
        toastr.success(t`Completed ${count} swipes.`, title);
    }
}

async function init() {
    const settings = extension_settings[extensionKey] ??= {};
    if (!isValidCount(settings.count)) settings.count = defaultCount;
    if (typeof settings.promptCount !== 'boolean') settings.promptCount = false;

    const folder = new URL('.', import.meta.url).pathname.split('/').at(-2);
    const settingsHtml = await renderExtensionTemplateAsync(`third-party/${folder}`, 'settings');
    document.querySelector('#extensions_settings').insertAdjacentHTML('beforeend', settingsHtml);

    const countInput = document.querySelector('#auto-swiper-default-count');
    countInput.value = String(settings.count);
    countInput.addEventListener('change', () => {
        if (!isValidCount(countInput.valueAsNumber)) {
            toastr.warning(invalidCountMessage(), title);
            countInput.value = String(settings.count);
            return;
        }
        settings.count = countInput.valueAsNumber;
        saveSettingsDebounced();
    });

    const promptInput = document.querySelector('#auto-swiper-prompt-count');
    promptInput.checked = settings.promptCount;
    promptInput.addEventListener('change', () => {
        settings.promptCount = promptInput.checked;
        saveSettingsDebounced();
    });

    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'mes_button auto-swiper-launcher fa-solid fa-forward';
    button.title = title;
    button.setAttribute('aria-label', title);
    button.addEventListener('click', async () => {
        if (button.disabled) return;
        button.disabled = true;
        try {
            await runBatch(settings);
        } finally {
            button.disabled = false;
        }
    });
    const chatElement = document.querySelector('#chat');
    const placeButton = () => {
        const toolbar = chatElement.querySelector(':scope > .last_mes:not([is_user="true"], [is_system="true"]) .mes_buttons');
        if (!toolbar) {
            button.remove();
        } else if (button.parentElement !== toolbar) {
            toolbar.prepend(button);
        }
    };
    new MutationObserver(placeButton).observe(chatElement, { childList: true });
    placeButton();
}

jQuery(() => {
    init().catch((error) => {
        console.error('[Auto Swiper] Initialization failed', error);
        toastr.error(t`Auto Swiper could not load. See the browser console for details.`, title);
    });
});
