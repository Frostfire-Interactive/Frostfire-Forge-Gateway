import Cache from "./cache.js";
const cache = Cache.getInstance();
import {cachedPlayerId, sendRequest} from "./socket.js";
import { friendsList, friendsListSearch } from "./ui.js";

function updateFriendsList(data: any) {

    if (!data?.friends) {
        return;
    }

    const list = Array.from(friendsList.querySelectorAll('.friend-name')) as HTMLElement[];

    list.forEach((item: HTMLElement) => {
        const name = item.innerText.toLowerCase();
        if (!data.friends.map((f: string) => f.toLowerCase()).includes(name)) {
            item.parentElement?.remove();
        }
    });

    data.friends.forEach((friend: string) => {
        const exists = list.some(item => item.innerText.toLowerCase() === friend.toLowerCase());
        if (!exists) {
            const friendElement = document.createElement("div");
            friendElement.classList.add("friend-item", "ui");

            const friendName = document.createElement("div");
            friendName.classList.add("friend-name");
            friendName.classList.add("ui");
            friendName.innerText = friend.charAt(0).toUpperCase() + friend.slice(1);
            friendElement.appendChild(friendName);

            const friendStatus = document.createElement("div");
            const isOnline = cache.onlinePlayers.has(friend.toLowerCase()) && friend.toLowerCase() !== Array.from(cache.players).find((p: any) => p.id === cachedPlayerId)?.username?.toLowerCase();
            friendStatus.classList.add("friend-status", isOnline ? "online" : "offline");
            friendStatus.classList.add("ui");
            friendElement.appendChild(friendStatus);

            friendsList.appendChild(friendElement);
        }
    });
    refreshFriendsCount();
}

// "2 online" on the right of the list's heading, kept current as friends log in and out.
function refreshFriendsCount() {
  const count = document.getElementById("friends-online-count");
  if (!count) return;
  const online = friendsList.querySelectorAll(".friend-status.online").length;
  count.textContent = friendsList.childElementCount ? `${online} online` : "";
}

function updateFriendOnlineStatus(friendName: string, isOnline: boolean) {
  const list = Array.from(friendsList.querySelectorAll('.friend-name')) as HTMLElement[];
  list.forEach((item: HTMLElement) => {
    const name = item.innerText.toLowerCase();
    if (name === friendName.toLowerCase()) {
      const statusElement = item.nextElementSibling as HTMLElement;
      if (statusElement) {
        statusElement.classList.toggle("online", isOnline);
        statusElement.classList.toggle("offline", !isOnline);
      }
    }
  });
  refreshFriendsCount();
}

function updateIgnoredList(names: string[]) {
  cache.ignored = new Set(names.map((name) => name.toLowerCase()));

  const title = document.getElementById("ignored-list-title");
  const list = document.getElementById("ignored-list-content");
  if (!title || !list) return;

  title.style.display = names.length ? "" : "none";
  list.replaceChildren();
  for (const name of names) {
    const item = document.createElement("div");
    item.classList.add("ignored-item", "ui");
    item.dataset.username = name.toLowerCase();

    const label = document.createElement("div");
    label.classList.add("ignored-name", "ui");
    label.innerText = name.charAt(0).toUpperCase() + name.slice(1);

    const remove = document.createElement("button");
    remove.type = "button";
    remove.classList.add("ignored-remove", "ui");
    remove.title = "Stop ignoring";
    remove.setAttribute("aria-label", `Stop ignoring ${label.innerText}`);
    remove.innerText = "×";
    remove.addEventListener("click", (event) => {
      event.stopPropagation();
      sendRequest({ type: "UNIGNORE_PLAYER", data: { username: name } });
    });

    item.append(label, remove);
    list.appendChild(item);
  }
}

export { updateFriendsList, updateFriendOnlineStatus, updateIgnoredList, friendsListSearch };