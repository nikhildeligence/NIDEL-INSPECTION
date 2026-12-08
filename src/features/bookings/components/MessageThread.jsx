/* Conversation bubbles and quieter booking updates, oldest to newest. */
import React, { useRef, useState } from "react";
import { CircleCheck, FileText, Send } from "lucide-react";
import { eventName, formatTime } from "../model/booking-model.js";
import "../styles/message-thread.css";

const conversationActions = new Set([
  "message",
  "question",
  "information_ask",
  "information_reply",
]);

export default function MessageThread({
  events,
  request,
  userId,
  onSend,
  busy,
  inputRef,
}) {
  const [message, setMessage] = useState("");
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState("");
  const [sent, setSent] = useState(false);
  const sendingRef = useRef(false);

  async function submitMessage(e) {
    e.preventDefault();
    const text = message.trim();
    if (!text || busy || sendingRef.current) return;
    sendingRef.current = true;
    setSending(true);
    setSendError("");
    setSent(false);
    try {
      await onSend(text);
      setMessage("");
      setSent(true);
      requestAnimationFrame(() => inputRef.current?.focus());
    } catch (error) {
      setSendError(
        error.message || "Could not send your message. Please try again.",
      );
    } finally {
      sendingRef.current = false;
      setSending(false);
    }
  }
  const isMessage = (event) =>
    conversationActions.has(event.action) && Boolean(event.note);
  const messages = events.filter(isMessage);
  const updates = events.filter((event) => !isMessage(event));

  function renderEvent(event) {
    const own = event.actor_id === userId;
    const author = own
      ? "You"
      : event.actor_id === request.inspector_id
        ? request.inspector_name || "Inspector"
        : request.client_name || "Client";
    const timestamp = formatTime(event.created_at, request.timezone);
    const conversation = conversationActions.has(event.action) && event.note;
    const Icon = event.action.startsWith("report_") ? FileText : CircleCheck;
    return (
      <li
        key={event.id}
        className={
          conversation
            ? `bk-chat-message${own ? " is-own" : ""}`
            : "bk-chat-activity"
        }
      >
        {conversation ? (
          <div className="bk-chat-bubble">
            <strong className="bk-chat-author">{author}</strong>
            {event.action !== "message" && (
              <span className="bk-chat-context">{eventName(event.action)}</span>
            )}
            <p>{event.note}</p>
            <time dateTime={event.created_at}>{timestamp}</time>
          </div>
        ) : (
          <>
            <Icon size={14} aria-hidden="true" />
            <div>
              <span>
                {author} · {eventName(event.action)}
              </span>
              <time dateTime={event.created_at}> · {timestamp}</time>
              {event.note && <p>{event.note}</p>}
            </div>
          </>
        )}
      </li>
    );
  }

  return (
    <div className="bk-conversation-layout">
      <section className="bk-conversation-panel" aria-label="Messages">
        <h4>
          Messages <span>{messages.length}</span>
        </h4>
        <p className="bk-conversation-description">
          Your conversation with{" "}
          {userId === request.inspector_id
            ? request.client_name || "the client"
            : request.inspector_name || "the inspector"}
          .
        </p>
        {messages.length ? (
          <ol className="bk-chat-thread" aria-label="Conversation messages">
            {messages.map(renderEvent)}
          </ol>
        ) : (
          <p className="bk-chat-empty">
            No messages yet. Write below to start a conversation.
          </p>
        )}
        <form className="bk-chat-composer" onSubmit={submitMessage}>
          <label>
            <span>Write a message</span>
            <textarea
              ref={inputRef}
              value={message}
              onChange={(e) => {
                setMessage(e.target.value);
                setSent(false);
                setSendError("");
              }}
              placeholder="Type your message…"
              rows={3}
              maxLength={2000}
              required
              disabled={busy || sending}
            />
          </label>
          <div className="bk-chat-composer-actions">
            <small>{message.length} / 2,000</small>
            <button
              type="submit"
              className="bk-primary"
              disabled={busy || sending || !message.trim()}
            >
              <Send size={16} aria-hidden="true" />
              {sending ? "Sending…" : "Send message"}
            </button>
          </div>
          {sendError && (
            <p className="bk-error" role="alert">
              {sendError}
            </p>
          )}
          {sent && (
            <p className="bk-chat-sent" role="status">
              Message sent.
            </p>
          )}
        </form>
      </section>
      <section className="bk-updates-panel" aria-label="Activity updates">
        <h4>
          Activity updates <span>{updates.length}</span>
        </h4>
        <p className="bk-conversation-description">
          Booking changes, reports and other updates.
        </p>
        {updates.length ? (
          <ol
            className="bk-updates-list"
            aria-label="Booking activity updates"
            tabIndex={0}
          >
            {updates.map(renderEvent)}
          </ol>
        ) : (
          <p className="bk-chat-empty">No activity updates yet.</p>
        )}
      </section>
    </div>
  );
}
