export function endConversation(id) {
    if (!id) return;
    const url = "/api/chat/session/" + encodeURIComponent(id) + "/end";
    if (!navigator.sendBeacon?.(url)) {
        void fetch(url, { method: "POST", keepalive: true }).catch(() => {});
    }
}

export function useConversationProfile(react, conversation, generation) {
    const [data, setData] = react.useState(null);
    const [error, setError] = react.useState(null);
    const [isPending, setPending] = react.useState(false);

    function accept(profile) {
        setData(profile);
        setError(null);
    }

    async function update(method, payload, key) {
        const version = generation.current;
        const response = await fetch("/api/profile" + (key ? "/" + encodeURIComponent(key) : ""), {
            method,
            headers: {
                "Content-Type": "application/json",
                "X-Chat-Session": conversation.current || ""
            },
            body: payload ? JSON.stringify(payload) : undefined
        });
        if (!response.ok) throw new Error("Could not update conversation profile");
        const profile = await response.json();
        if (generation.current !== version) {
            endConversation(profile.conversation_id);
            return;
        }
        conversation.current = profile.conversation_id;
        accept(profile);
    }

    function updateSafely(method, payload, key) {
        const version = generation.current;
        setPending(true);
        return update(method, payload, key).catch(error => {
            if (generation.current === version) setError(error);
        }).finally(() => {
            setPending(false);
        });
    }

    return { data, error, isError: Boolean(error), isPending, accept, updateSafely };
}
