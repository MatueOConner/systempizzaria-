"use client";
import Sidebar from "@/components/Sidebar";
import { EmpresaProvider } from "@/lib/empresa";
export default function L({ children }: { children: React.ReactNode }) {
  return <EmpresaProvider><div className="md:flex min-h-screen"><Sidebar /><main className="flex-1 p-4 md:p-8 max-w-[1400px]">{children}</main></div></EmpresaProvider>;
}
