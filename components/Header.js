'use client'

import { useState } from 'react'
import Link from 'next/link'

import { supabase } from '@/lib/supabaseClient'
import { useAuth } from './AuthProvider'
import { PLAN_UI } from '@/lib/planUI'

export default function Header() {
  const [open, setOpen] = useState(false)

  const { user, profile } = useAuth()

  async function handleLogout() {
    const { error } = await supabase.auth.signOut()

    if (error) {
      alert(error.message)
      return
    }

    setOpen(false)
    window.location.href = '/login'
  }

  return (
    <>
      {/* =========================
          HEADER
      ========================= */}
      <header className="no-print sticky top-0 z-30 border-b border-white/40 bg-white/80 px-3 py-2.5 sm:px-4 sm:py-3 shadow-sm backdrop-blur">
        <div className="mx-auto flex max-w-4xl items-center justify-between">

          {/* ロゴ */}
          <Link
            href={user ? '/' : '/demo'}
            className="group min-w-0"
          >
            <div className="flex items-center gap-2 sm:gap-3">

              <div className="hidden min-[370px]:flex h-9 w-9 shrink-0 sm:h-11 sm:w-11 items-center justify-center rounded-2xl bg-gradient-to-br from-sky-100 to-violet-100 text-xl shadow-sm transition group-hover:scale-105">
                🪷
              </div>

              <div className="min-w-0">
                <h1 className="text-[15px] sm:text-lg font-bold tracking-wide text-gray-800">
                  Asana Dictionary
                </h1>

                <p className="text-[9px] tracking-[0.07em] text-gray-500 sm:text-[11px] sm:tracking-[0.2em]">
                  YOGA • PILATES • TRAINING
                </p>
              </div>
            </div>
          </Link>

          {/* ログイン済みユーザー情報 */}
          {profile && (
            <div className="min-w-[82px] flex-1 px-1.5 text-right sm:px-3">

              <p className="truncate text-xs font-bold text-gray-700 sm:text-sm">
                {profile.display_name} 様
              </p>

              <div className="flex items-center justify-end gap-1 whitespace-nowrap sm:gap-2">

                <p className="text-[10px] text-gray-400 sm:text-xs">
                  β版
                </p>

                {profile?.plan && (
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                      PLAN_UI[profile.plan]?.badge ||
                      'bg-gray-100 text-gray-500'
                    }`}
                  >
                    {PLAN_UI[profile.plan]?.label || profile.plan}
                  </span>
                )}

              </div>
            </div>
          )}

          {/* ハンバーガーメニュー */}
          <button
            type="button"
            onClick={() => setOpen(true)}
            className="print-hide-menu shrink-0 rounded-2xl border border-gray-200 bg-white/90 px-3 py-2 sm:px-4 text-sm text-gray-600 shadow-sm transition hover:scale-105 hover:bg-gray-50"
          >
            ☰
          </button>

        </div>
      </header>


      {/* =========================
          OVERLAY
      ========================= */}
      {open && (
        <div
          className="no-print fixed inset-0 z-40 bg-black/40 backdrop-blur-sm"
          onClick={() => setOpen(false)}
        />
      )}


      {/* =========================
          SIDE MENU
      ========================= */}
      <aside
        className={`no-print fixed right-0 top-0 z-50 h-full w-72 overflow-y-auto bg-white p-6 text-gray-800 shadow-xl transition-transform duration-300 ${
          open ? 'translate-x-0' : 'translate-x-full'
        }`}
      >

        {/* メニュー上部 */}
        <div className="mb-8 flex items-start justify-between">

          <div>
            <p className="text-2xl font-bold">
              🪷
            </p>

            <h2 className="text-xl font-bold tracking-wide">
              Asana Dictionary
            </h2>

            <p className="text-sm text-gray-500">
              YOGA • PILATES • TRAINING
            </p>
          </div>

          <button
            type="button"
            onClick={() => setOpen(false)}
            className="rounded-xl border border-gray-200 px-3 py-1 text-gray-500"
          >
            ×
          </button>

        </div>


        <nav className="flex flex-col gap-4 text-lg text-gray-800">

          {/* =========================
              ログイン済み
          ========================= */}
          {user ? (
            <>

              <Link
                href="/"
                onClick={() => setOpen(false)}
                className="rounded-lg px-3 py-2 text-gray-700 transition hover:bg-gray-100"
              >
                🏠 ホーム
              </Link>

              <Link
                href="/asanas"
                onClick={() => setOpen(false)}
                className="rounded-lg px-3 py-2 text-gray-700 transition hover:bg-gray-100"
              >
                📚 一覧
              </Link>

              <Link
                href="/asana-create"
                onClick={() => setOpen(false)}
                className="rounded-lg px-3 py-2 text-gray-700 transition hover:bg-gray-100"
              >
                ➕ 新規登録
              </Link>

              <Link
                href="/sequences"
                onClick={() => setOpen(false)}
                className="rounded-lg px-3 py-2 text-gray-700 transition hover:bg-gray-100"
              >
                🧘‍♀️ シークエンス
              </Link>

              <Link
                href="/today-asana"
                onClick={() => setOpen(false)}
                className="rounded-lg px-3 py-2 transition hover:bg-violet-50 hover:text-violet-700"
              >
                🌙 今日のおすすめ
              </Link>

              <Link
                href="/presets"
                onClick={() => setOpen(false)}
                className="rounded-lg px-3 py-2 transition hover:bg-emerald-50 hover:text-emerald-700"
              >
                📦 テンプレート
              </Link>

              <Link
                href="/mypage"
                onClick={() => setOpen(false)}
                className="rounded-lg px-3 py-2 transition hover:bg-sky-50 hover:text-sky-700"
              >
                👤 マイページ
              </Link>

              <Link
                href="/admin"
                onClick={() => setOpen(false)}
                className="rounded-lg px-3 py-2 transition hover:bg-amber-50 hover:text-amber-700"
              >
                🔒 管理者ルーム
              </Link>

            </>
          ) : (
            <>

              {/* =========================
                  未ログイン・デモ
              ========================= */}

              <Link
                href="/demo"
                onClick={() => setOpen(false)}
                className="rounded-xl bg-violet-50 px-3 py-3 font-bold text-violet-700 transition hover:bg-violet-100"
              >
                👀 登録なしで体験
              </Link>

              <Link
  href="/asanas"
  onClick={() => setOpen(false)}
  className="rounded-lg px-3 py-2 text-gray-700 transition hover:bg-violet-50 hover:text-violet-700"
>
  📚 辞書体験
</Link>

              <Link
                href="/sequences"
                onClick={() => setOpen(false)}
                className="rounded-lg px-3 py-2 text-gray-700 transition hover:bg-sky-50 hover:text-sky-700"
              >
                🧘‍♀️ シークエンス体験
              </Link>

              <Link
                href="/presets"
                onClick={() => setOpen(false)}
                className="rounded-lg px-3 py-2 text-gray-700 transition hover:bg-emerald-50 hover:text-emerald-700"
              >
                📦 パッケージ体験
              </Link>


              {/* 登録への導線 */}
              <div className="mt-3 rounded-2xl bg-gradient-to-r from-sky-50 to-violet-50 p-4">

                <p className="text-xs font-bold text-gray-700">
                  🪷 無料登録でもっと便利に
                </p>

                <p className="mt-1 text-[11px] leading-relaxed text-gray-500">
                  自分の辞書作成・新規登録・今日のおすすめ・マイページなどが使えるようになります。
                </p>

                <Link
                  href="/login"
                  onClick={() => setOpen(false)}
                  className="mt-3 block rounded-xl bg-white px-3 py-2 text-center text-sm font-bold text-violet-700 shadow-sm ring-1 ring-violet-100 transition hover:bg-violet-50"
                >
                  🔑 ログイン・新規登録
                </Link>

              </div>

            </>
          )}


          {/* =========================
              SUPPORT
          ========================= */}
          <div className="mt-6 border-t pt-6">

            <p className="mb-3 px-3 text-xs font-bold uppercase tracking-widest text-gray-400">
              Support
            </p>

            <div className="flex flex-col gap-2 text-sm">

              <Link
                href="/guide"
                onClick={() => setOpen(false)}
                className="rounded-lg px-3 py-2 text-gray-600 transition hover:bg-orange-50 hover:text-orange-600"
              >
                📖 使い方ガイド
              </Link>

              {/* お問い合わせはログイン後のみ */}
              {user && (
                <Link
                  href="/contact"
                  onClick={() => setOpen(false)}
                  className="rounded-lg px-3 py-2 text-gray-600 transition hover:bg-sky-50 hover:text-sky-700"
                >
                  📩 お問い合わせ
                </Link>
              )}

              <Link
                href="/disclaimer"
                onClick={() => setOpen(false)}
                className="rounded-lg px-3 py-2 text-gray-600 transition hover:bg-gray-100"
              >
                ⚠️ 免責事項
              </Link>

              <Link
                href="/privacy"
                onClick={() => setOpen(false)}
                className="rounded-lg px-3 py-2 text-gray-600 transition hover:bg-purple-50 hover:text-purple-700"
              >
                🔒 プライバシーポリシー
              </Link>


              {/* ログアウトはログイン時のみ */}
              {user && (
                <button
                  type="button"
                  onClick={handleLogout}
                  className="mt-6 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-bold text-red-600 transition hover:bg-red-100"
                >
                  🚪 ログアウト
                </button>
              )}

            </div>
          </div>

        </nav>
      </aside>
    </>
  )
}
