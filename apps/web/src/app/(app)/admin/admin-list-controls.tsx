"use client";

import { Input } from "@masc-landing/ui/components/input";
import { useTranslations } from "next-intl";
import { useState } from "react";

import Pager from "@/components/pager";
import { useDebouncedValue } from "@/hooks/use-debounced-value";

/** Search text and page number for a server-side list. Searching always starts again at the first page. */
export function useListControls() {
	const [text, setText] = useState("");
	const [page, setPage] = useState(0);
	const search = useDebouncedValue(text.trim());
	return { text, search, page, setPage, setText: (value: string) => { setText(value); setPage(0); } };
}

export function AdminSearch({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) {
	return <Input className="admin-list-search" type="search" maxLength={100} value={value} placeholder={label} aria-label={label}
		onChange={(event) => onChange(event.target.value)} />;
}

export function AdminPagination({ page, pageSize, total, onChange }: {
	page: number; pageSize: number; total: number; onChange: (page: number) => void;
}) {
	const t = useTranslations("Admin.pagination");
	const pages = Math.max(1, Math.ceil(total / pageSize));
	return <Pager label={t("label")} position={t("page", { page: page + 1, pages, total })} previousLabel={t("previous")} nextLabel={t("next")}
		onPrevious={page > 0 && (() => onChange(page - 1))} onNext={page + 1 < pages && (() => onChange(page + 1))} />;
}
