"use client";

import { ArrowDownIcon, CheckIcon, CreditCardIcon, LoaderCircleIcon, RefreshCwIcon, TicketIcon, XCircleIcon } from "lucide-react";

import { useTicketNotifications } from "@/components/tickets/use-ticket-notifications";
import { Button } from "@masc-landing/ui/components/button";
import { ConfirmationDialog } from "@masc-landing/ui/components/confirmation-dialog";
import { useEffect } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useLocale, useTranslations } from "next-intl";
import Link from "next/link";
import { trpc } from "@/utils/trpc";
import TicketCard, { TicketTime } from "@/components/tickets/ticket-card";
import { TicketHeading, TicketLoading, TicketError } from "@/components/tickets/ticket-ui";

export default function OrderStatus({ id }: { id: string }) {
	const t = useTranslations("Tickets");
	const notify = useTicketNotifications();
	const locale = useLocale();
	const order = useQuery({ ...trpc.tickets.order.queryOptions({ id }), refetchInterval: query => ["creating", "pending", "processing"].includes(query.state.data?.order.paymentStatus ?? "") ? 5000 : false });
	const verify = useMutation(trpc.tickets.verifyOrder.mutationOptions({ onSuccess: () => { void order.refetch(); } }));
	const cancel = useMutation(trpc.tickets.cancel.mutationOptions({
		onSuccess: async () => {
			const current = await order.refetch();
			if (current.error) { notify.error(current.error); return; }
			if (current.data?.order.paymentStatus === "cancelled") notify.success(t("notifications.cancelled"));
			else notify.info(t("notifications.cancellationChecked"));
		},
		onError: notify.error,
	}));
	const paymentStatus = order.data?.order.paymentStatus;
	const verifyPayment = verify.mutate;
	useEffect(() => {
		verifyPayment({ id });
		const interval = window.setInterval(() => { if (["creating", "pending", "processing"].includes(paymentStatus ?? "")) verifyPayment({ id }); }, 15000);
		return () => window.clearInterval(interval);
	}, [id, paymentStatus, verifyPayment]);
	const value = order.data?.order;
	const isPaid = value?.paymentStatus === "paid";
	const ticketsReady = value?.fulfillmentStatus === "issued" && Boolean(order.data?.tickets.length);
	const total = value && new Intl.NumberFormat(locale, { style: "currency", currency: "VND", maximumFractionDigits: 0 }).format(value.snapshot.totalPrice);
	return <><TicketHeading title={t(isPaid ? "success.title" : "orderStatus")} description={t(isPaid ? "success.intro" : "statusIntro")} action={<Button className="ticket-button-neutral" nativeButton={false} render={<Link href="/my-tickets" />} variant="outline"><TicketIcon aria-hidden="true" />{t("myTickets")}</Button>} /><TicketError error={order.error} />{order.isPending && <TicketLoading />}
		{value && <>{isPaid ? <section className="ticket-panel ticket-payment-success" aria-live="polite" aria-labelledby="payment-success-heading">
			<div className="ticket-payment-success-heading">
				<div className="ticket-payment-success-icon"><CheckIcon aria-hidden="true" /></div>
				<div><p className="ticket-payment-success-label">{t("success.confirmed")}</p>
					<h2 id="payment-success-heading">{ticketsReady ? t("success.ready") : value.fulfillmentStatus === "review" ? t("fulfillment.review") : t("success.preparing")}</h2>
					<p>{ticketsReady ? t("success.readyDescription") : value.fulfillmentStatus === "review" ? t("backgroundFulfillment") : t("success.preparingDescription")}</p>
				</div>
			</div>
			<dl className="ticket-payment-success-summary">
				<div><dt>{t("package")}</dt><dd>{t("bundleSelection", { count: value.snapshot.bundleQuantity ?? 1, name: value.snapshot.packageName })}{value.snapshot.promo && <p>{t("promo.used", { code: value.snapshot.promo.code })}</p>}</dd></div>
				<div><dt>{t("success.quantityLabel")}</dt><dd>{t("quantity", { count: value.snapshot.quantity })}</dd></div>
				<div><dt>{t("success.totalPaid")}</dt><dd>{total}</dd></div>
			</dl>
			{value.issue && <p className="ticket-warning">{t.has(`issues.${value.issue}`) ? t(`issues.${value.issue}`) : t("issues.providerMismatch")}</p>}
			<div className="ticket-payment-success-footer">
				<div className="ticket-actions">{ticketsReady ? <Button className="ticket-button-success" nativeButton={false} render={<a href="#order-tickets" />}><TicketIcon aria-hidden="true" />{t("success.viewTickets")}<ArrowDownIcon aria-hidden="true" /></Button> : <Button className="ticket-button-utility" type="button" disabled={verify.isPending} onClick={() => verify.mutate({ id }, { onSuccess: () => notify.info(t("notifications.statusChecked")), onError: notify.error })}><RefreshCwIcon aria-hidden="true" />{t("refreshStatus")}</Button>}</div>
				{value.paidAt && <p className="ticket-payment-success-time">{t("success.paidAt")}<br /><TicketTime value={value.paidAt} /></p>}
			</div>
			<TicketError error={verify.error || cancel.error} />
		</section> : <section className="ticket-panel" aria-live="polite"><h2>{t(`payment.${value.paymentStatus}`)}</h2><p>{t("fulfillmentLabel")}: {t(`fulfillment.${value.fulfillmentStatus}`)}</p>
			{value.snapshot.promo && <p>{t("promo.used", { code: value.snapshot.promo.code })}</p>}<p>{t("bundleSelection", { count: value.snapshot.bundleQuantity ?? 1, name: value.snapshot.packageName })} · {t("quantity", { count: value.snapshot.quantity })} · {new Intl.NumberFormat(locale, { style: "currency", currency: "VND", maximumFractionDigits: 0 }).format(value.snapshot.totalPrice)}</p>
			{["creating", "pending", "processing"].includes(value.paymentStatus) && <div className="ticket-payment-status" role="status"><LoaderCircleIcon className="motion-safe:animate-spin" aria-hidden="true" /><p>{t("confirming")}</p></div>}
			{value.issue && <p className="ticket-warning">{t.has(`issues.${value.issue}`) ? t(`issues.${value.issue}`) : t("issues.providerMismatch")}</p>}
			<p>{t("expires")}: <TicketTime value={value.expiresAt} /></p>
			<div className="ticket-actions">{value.checkoutUrl && !value.checkoutClosedAt && (["pending", "processing"].includes(value.paymentStatus) || value.issue === "underpaid") && new Date(value.expiresAt).getTime() > Date.now() && <Button className="ticket-button-primary" nativeButton={false} render={<a href={value.checkoutUrl} rel="noreferrer" />}><CreditCardIcon aria-hidden="true" />{t("continuePayment")}</Button>}
			{!value.checkoutClosedAt && (["creating", "pending", "processing"].includes(value.paymentStatus) || value.issue === "underpaid") && <ConfirmationDialog
				trigger={<Button className="ticket-button-danger" type="button" variant="outline" disabled={cancel.isPending || verify.isPending}><XCircleIcon aria-hidden="true" />{t("cancelCheckout")}</Button>}
				title={t("cancelCheckoutConfirm.title")} description={t("cancelCheckoutConfirm.description")}
				confirmLabel={t("cancelCheckout")} cancelLabel={t("cancelCheckoutConfirm.keep")} icon={<XCircleIcon />} tone="destructive"
				onConfirm={() => cancel.mutate({ id })} />}
			{value.fulfillmentStatus !== "issued" && <Button className="ticket-button-utility" type="button" disabled={verify.isPending} onClick={() => verify.mutate({ id }, { onSuccess: () => notify.info(t("notifications.statusChecked")), onError: notify.error })}><RefreshCwIcon aria-hidden="true" />{t("refreshStatus")}</Button>}</div><TicketError error={verify.error || cancel.error} />
			<p>{t("backgroundFulfillment")}</p></section>}
			{Boolean(order.data?.tickets.length) && <section id="order-tickets" className="ticket-order-tickets" aria-labelledby="order-tickets-heading"><h2 id="order-tickets-heading">{t("success.ticketsTitle")}</h2><div className="ticket-grid">{order.data?.tickets.map(ticket => <TicketCard key={ticket.id} ticket={ticket} />)}</div></section>}
		</>}
	</>;
}
