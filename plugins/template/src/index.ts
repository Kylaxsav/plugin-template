import { findByName, findByStoreName } from "@vendetta/metro";
import { after } from "@vendetta/patcher";
import { React, ReactNative } from "@vendetta/metro/common";
import { storage } from "@vendetta/plugin";
import { useProxy } from "@vendetta/storage";

const { View, Image, Text } = ReactNative;

const UserStore = findByStoreName("UserStore");
const MessageReactionsStore = findByStoreName("MessageReactionsStore");
const Reactions = findByName("Reactions", false);

// Default settings
storage.maxAvatars ??= 3;
storage.avatarSize ??= 16;

function ReactorAvatars({
    channelId,
    messageId,
    emoji,
}: {
    channelId: string;
    messageId: string;
    emoji: { id?: string; name: string };
}) {
    useProxy(storage);

    const reactionsMap = MessageReactionsStore?.getReactions?.(
        channelId,
        messageId,
        emoji
    );

    if (!reactionsMap) return null;

    // Extract user IDs from the reaction store map/object
    const userIds: string[] = Array.isArray(reactionsMap)
        ? reactionsMap
        : reactionsMap instanceof Map
          ? Array.from(reactionsMap.keys())
          : Object.keys(reactionsMap);

    if (!userIds.length) return null;

    const max = Number(storage.maxAvatars) || 3;
    const size = Number(storage.avatarSize) || 16;
    const visibleIds = userIds.slice(0, max);
    const overflow = userIds.length - visibleIds.length;

    return React.createElement(
        View,
        {
            style: {
                flexDirection: "row",
                alignItems: "center",
                marginLeft: 4,
            },
        },
        visibleIds.map((userId, idx) => {
            const user = UserStore?.getUser?.(userId);
            if (!user) return null;

            const avatarUrl = user.getAvatarURL
                ? user.getAvatarURL(false, size * 2)
                : user.avatar
                  ? `https://cdn.discordapp.com/avatars/${user.id}/${user.avatar}.png?size=64`
                  : `https://cdn.discordapp.com/embed/avatars/${Number(BigInt(user.id) >> 22n) % 6}.png`;

            return React.createElement(Image, {
                key: userId,
                source: { uri: avatarUrl },
                style: {
                    width: size,
                    height: size,
                    borderRadius: size / 2,
                    marginLeft: idx === 0 ? 0 : -(size * 0.3),
                    borderWidth: 1,
                    borderColor: "#1e1f22",
                },
            });
        }),
        overflow > 0
            ? React.createElement(
                  Text,
                  {
                      style: {
                          fontSize: 10,
                          color: "#b5bac1",
                          marginLeft: 3,
                          fontWeight: "600",
                      },
                  },
                  `+${overflow}`
              )
            : null
    );
}

let unpatch: (() => void) | undefined;

export default {
    onLoad() {
        if (!Reactions?.default) return;

        unpatch = after("default", Reactions, ([props], res) => {
            const message = props?.message;
            if (!message?.reactions?.length || !res?.props?.children) return res;

            const children = Array.isArray(res.props.children)
                ? res.props.children
                : [res.props.children];

            res.props.children = children.map((reactionNode: any, index: number) => {
                const reaction = message.reactions[index];
                if (!reaction || !reactionNode?.props) return reactionNode;

                const existingChildren = Array.isArray(reactionNode.props.children)
                    ? reactionNode.props.children
                    : [reactionNode.props.children];

                return React.cloneElement(
                    reactionNode,
                    {},
                    ...existingChildren,
                    React.createElement(ReactorAvatars, {
                        key: `who-reacted-${reaction.emoji?.id ?? reaction.emoji?.name}`,
                        channelId: message.channel_id,
                        messageId: message.id,
                        emoji: reaction.emoji,
                    })
                );
            });

            return res;
        });
    },
    onUnload() {
        unpatch?.();
    },
};
