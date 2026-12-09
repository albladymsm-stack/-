import React, { useState, useEffect } from "react";
import {
  ADMIN_NOTIFICATIONS_UPDATED_EVENT,
  StoreAdminNotification,
  clearAdminNotifications,
  getAdminNotifications,
  markAdminNotificationRead,
  markAllNotificationsRead,
} from "../utils/adminNotifications";

interface AdminNotificationsPanelProps {
  onNotificationClick?: (item: StoreAdminNotification) => void;
}

export default function AdminNotificationsPanel({
  onNotificationClick,
}: AdminNotificationsPanelProps) {
  const [notifications, setNotifications] = useState<StoreAdminNotification[]>(
    () => getAdminNotifications()
  );

  const refreshNotifications = () => {
    setNotifications(getAdminNotifications());
  };

  useEffect(() => {
    refreshNotifications();
    window.addEventListener("storage", refreshNotifications);
    window.addEventListener(
      ADMIN_NOTIFICATIONS_UPDATED_EVENT,
      refreshNotifications
    );
    return () => {
      window.removeEventListener("storage", refreshNotifications);
      window.removeEventListener(
        ADMIN_NOTIFICATIONS_UPDATED_EVENT,
        refreshNotifications
      );
    };
  }, []);

  const unreadCount = notifications.filter((n) => !n.read).length;

  return (
    <div
      dir="rtl"
      className="rounded-2xl bg-[#111b24] border border-white/10 p-4 space-y-3 text-white"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <h3 className="text-sm font-bold">الإشعارات</h3>
          {unreadCount > 0 && (
            <span className="px-2 py-0.5 rounded-full bg-emerald-500 text-slate-950 font-bold text-[11px]">
              {unreadCount} جديد
            </span>
          )}
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setNotifications(markAllNotificationsRead())}
            className="px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/15 text-[11px] cursor-pointer"
          >
            تعليم كمقروء
          </button>
          <button
            type="button"
            onClick={() => setNotifications(clearAdminNotifications())}
            className="px-2.5 py-1 rounded-lg bg-red-500/15 hover:bg-red-500/25 text-[11px] text-red-300 cursor-pointer"
          >
            مسح
          </button>
        </div>
      </div>

      {notifications.length === 0 ? (
        <div className="rounded-xl bg-[#0b1218] border border-white/5 p-4 text-center text-xs text-slate-400">
          لا توجد إشعارات جديدة حتى الآن.
        </div>
      ) : (
        <div className="space-y-2 max-h-96 overflow-y-auto">
          {notifications.map((item) => (
            <div
              key={item.id}
              onClick={() => {
                if (!item.read) {
                  setNotifications(markAdminNotificationRead(item.id));
                }
                if (typeof onNotificationClick === "function") {
                  onNotificationClick(item);
                }
              }}
              className={`rounded-xl p-3 border text-xs space-y-1 transition-all ${
                onNotificationClick ? "cursor-pointer hover:border-emerald-500/40" : ""
              } ${
                item.read
                  ? "bg-[#0b1218] border-white/5 text-slate-300"
                  : "bg-emerald-500/10 border-emerald-500/30 text-white"
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold text-emerald-300">{item.title}</span>
                <span className="text-[10px] text-slate-400">
                  {new Date(item.createdAt).toLocaleTimeString("ar-SA", {
                    hour: "2-digit",
                    minute: "2-digit",
                  })}
                </span>
              </div>
              <p className="text-slate-200 leading-relaxed">{item.message}</p>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
