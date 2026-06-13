"use client";

import { KanbanBoard } from "@/components/KanbanBoard";
import { LoginPage } from "@/components/LoginPage";
import { SessionProvider, useSession } from "@/components/SessionContext";

function HomeContent() {
  const { user, login, logout } = useSession();

  if (!user) {
    return <LoginPage onLogin={login} />;
  }

  return <KanbanBoard onLogout={logout} username={user.username} />;
}

export default function Home() {
  return (
    <SessionProvider>
      <HomeContent />
    </SessionProvider>
  );
}
