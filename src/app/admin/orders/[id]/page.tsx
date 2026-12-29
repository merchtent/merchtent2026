import { notFound } from "next/navigation";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import OrderStatusUpdater from "@/components/admin/OrderStatusUpdater";
import OrderTerminalActions from "@/components/admin/OrderTerminalActions";
import OrderServiceCases from "@/components/admin/OrderServiceCases";


import { getServerSupabase } from "@/lib/supabase/server";
import { normaliseExternalUrl } from "@/lib/urls";
import { recordStripeFee, recordSupplierTax } from "./supplier-tax-actions";

function money(cents?: number | null) {
    return new Intl.NumberFormat("en-AU", { style: "currency", currency: "AUD" }).format((cents ?? 0) / 100);
}

function StatusBadge({ status }: { status: string }) {
    const map: Record<string, string> = {
        pending: "bg-yellow-500/20 text-yellow-400",
        paid: "bg-blue-500/20 text-blue-400",
        in_production: "bg-purple-500/20 text-purple-400",
        shipped: "bg-green-500/20 text-green-400",
        delivered: "bg-green-500/20 text-green-400",
        cancelled: "bg-red-500/20 text-red-300",
        refunded: "bg-red-500/20 text-red-300",
        default: "bg-neutral-700 text-neutral-300",
    };

    return (
        <span
            className={`border px-3 py-1 text-[10px] font-black uppercase tracking-[0.12em] ${map[status] || map.default
                }`}
        >
            {status?.replaceAll("_", " ")}
        </span>
    );
}

type OrderItem = {
    id: string;
    title?: string | null;
    color_label?: string | null;
    size?: string | null;
    size_label?: string | null;
    unit_price_cents?: number | null;
    qty?: number | null;
    artist_cut_cents?: number | null;
    supplier_postage_ex_gst_cents?: number | null;
    supplier_postage_gst_cents?: number | null;
    supplier_cost_ex_gst_cents?: number | null;
    supplier_cost_gst_cents?: number | null;
    supplier_cost_inc_gst_cents?: number | null;
    supplier_tax_invoice_reference?: string | null;
    supplier_tax_recorded_at?: string | null;
    artists?: { display_name?: string | null } | { display_name?: string | null }[] | null;
};

type OrderStatusEvent = {
    id: string;
    from_status: string | null;
    to_status: string;
    reason: string | null;
    metadata: Record<string, unknown> | null;
    created_at: string;
};

type OrderServiceCase = {
    id: string;
    case_number: string;
    case_type: "return" | "reprint" | "refund" | "cancellation";
    status: "open" | "awaiting_customer" | "awaiting_supplier" | "approved" | "in_progress" | "resolved" | "rejected" | "cancelled";
    priority: "low" | "normal" | "high" | "urgent";
    summary: string;
    customer_request: string | null;
    resolution: string | null;
    supplier_reference: string | null;
    order_item_ids: string[];
    created_at: string;
    updated_at: string;
};

type OrderServiceCaseEvent = {
    id: string;
    service_case_id: string;
    event_type: string;
    from_status: string | null;
    to_status: string | null;
    note: string | null;
    created_at: string;
};

function firstJoined<T>(value: T | T[] | null | undefined): T | null {
    return Array.isArray(value) ? value[0] ?? null : value ?? null;
}

export default async function OrderViewPage({
    params,
}: {
    params: Promise<{ id: string }>;
}) {
    const { id } = await params;

    const supabase = getServerSupabase();

    const { data: order, error } = await supabase
        .from("orders")
        .select(`
            *,
            order_items (
                *,
                artists (
                    id,
                    display_name,
                    slug
                )
            )
        `)
        .eq("id", id)
        .single();

    if (error || !order) {
        notFound();
    }

    const { data: statusEvents } = await supabase
        .from("order_status_events")
        .select("id, from_status, to_status, reason, metadata, created_at")
        .eq("order_id", id)
        .order("created_at", { ascending: false });

    const timeline = (statusEvents ?? []) as OrderStatusEvent[];
    const { data: serviceCases } = await supabase
        .from("order_service_cases")
        .select("id, case_number, case_type, status, priority, summary, customer_request, resolution, supplier_reference, order_item_ids, created_at, updated_at")
        .eq("order_id", id)
        .order("created_at", { ascending: false });
    const { data: serviceCaseEvents } = await supabase
        .from("order_service_case_events")
        .select("id, service_case_id, event_type, from_status, to_status, note, created_at")
        .eq("order_id", id)
        .order("created_at", { ascending: false });
    const trackingUrl = normaliseExternalUrl(order.tracking_url);

    const itemsSubtotal =
        order.order_items
            ?.filter(
                (item: OrderItem) =>
                    !item.title?.toLowerCase().includes("shipping")
            )
            .reduce(
                (sum: number, item: OrderItem) =>
                    sum +
                    ((item.unit_price_cents ?? 0) *
                        (item.qty ?? 0)),
                0
            ) ?? 0;

    const shippingLine =
        order.order_items?.find(
            (item: OrderItem) =>
                item.title?.toLowerCase().includes("shipping")
        );

    const calculatedShipping =
        order.shipping_cents || shippingLine?.unit_price_cents || Math.max(0, (order.subtotal_cents ?? 0) - itemsSubtotal);

    const costItems: OrderItem[] = (order.order_items ?? []).filter(
        (item: OrderItem) => !item.title?.toLowerCase().includes("shipping")
    );
    const artistEarnings = costItems.reduce(
        (sum, item) => sum + (item.artist_cut_cents ?? 0) * (item.qty ?? 0), 0
    );
    const supplierCosts = costItems.reduce(
        (sum, item) => sum + (item.supplier_cost_inc_gst_cents ?? 0), 0
    );
    const costsComplete = costItems.length > 0 && costItems.every(
        (item) => item.supplier_cost_inc_gst_cents != null
    ) && order.stripe_fee_cents != null;

    const calculatedTotal = order.total_cents ?? (
        itemsSubtotal +
        calculatedShipping -
        (order.discount_cents ?? 0));

    return (
        <main className="min-h-screen bg-black text-white">

            <div>

                {/* Header */}

                <section className="border-b border-neutral-800 p-5 md:p-8">
                <div className="flex flex-col gap-5 md:flex-row md:items-start md:justify-between">

                    <div>
                        <Link
                            href="/admin/orders"
                            className="mb-4 inline-flex items-center gap-2 text-sm font-black uppercase tracking-[0.12em] text-lime-300 hover:text-white"
                        >
                            <ArrowLeft className="h-4 w-4" />
                            Back to Orders
                        </Link>

                        <p className="text-[11px] font-black uppercase tracking-[0.28em] text-red-500">Order record</p>
                        <h1 className="mt-2 text-5xl font-black uppercase leading-[0.88] md:text-7xl">
                            {order.order_number || order.id}
                        </h1>

                        <div className="mt-3">
                            <StatusBadge status={order.status} />
                        </div>
                    </div>

                    <div className="text-right">
                        <div className="text-[10px] font-black uppercase tracking-[0.18em] text-neutral-500">
                            Order Date
                        </div>

                        <div className="mt-2 font-black">
                            {new Date(
                                order.created_at
                            ).toLocaleString()}
                        </div>
                    </div>

                </div>
                </section>

                <section className="border-b border-neutral-800 bg-neutral-950 p-5 md:p-8">

                    <h2 className="font-black text-lg mb-4">
                        Order Actions
                    </h2>

                    <OrderStatusUpdater
                        orderId={order.id}
                        currentStatus={order.status}
                        currentTrackingNumber={order.tracking_code}
                        currentCarrier={order.tracking_carrier}
                    />

                    <OrderTerminalActions
                        orderId={order.id}
                        currentStatus={order.status}
                        hasPayment={Boolean(order.stripe_payment_intent)}
                    />

                </section>

                <OrderServiceCases
                    orderId={order.id}
                    cases={(serviceCases ?? []) as OrderServiceCase[]}
                    items={(order.order_items ?? [])
                        .filter((item: OrderItem) => !item.title?.toLowerCase().includes("shipping"))
                        .map((item: OrderItem) => ({
                            id: item.id,
                            title: item.title ?? null,
                            size: item.size_label?.trim() || item.size || null,
                            colorLabel: item.color_label ?? null,
                        }))}
                    events={(serviceCaseEvents ?? []) as OrderServiceCaseEvent[]}
                />

                {/* Top Row */}

                <section className="grid gap-px bg-neutral-800 p-px lg:grid-cols-2">

                    {/* Customer */}

                    <div className="bg-neutral-950 p-6">

                        <h2 className="font-black text-lg mb-4">
                            Customer
                        </h2>

                        <div className="space-y-2">

                            <div>
                                <div className="text-neutral-500 text-sm">
                                    Name
                                </div>

                                <div>
                                    {order.first_name} {order.last_name}
                                </div>
                            </div>

                            <div>
                                <div className="text-neutral-500 text-sm">
                                    Email
                                </div>

                                <div>{order.email || "-"}</div>
                            </div>

                            <div>
                                <div className="text-neutral-500 text-sm">
                                    Phone
                                </div>

                                <div>{order.phone || "-"}</div>
                            </div>

                        </div>

                    </div>

                    {/* Shipping */}

                    <div className="bg-neutral-950 p-6">

                        <h2 className="font-black text-lg mb-4">
                            Shipping Address
                        </h2>

                        <div className="space-y-1 text-neutral-300">

                            <div>{order.line1}</div>

                            {order.line2 && (
                                <div>{order.line2}</div>
                            )}

                            <div>
                                {order.city} {order.state}
                            </div>

                            <div>{order.postal_code}</div>

                            <div>{order.country}</div>

                        </div>

                    </div>

                </section>

                {/* Items */}

                <section className="border-b border-neutral-800 bg-black p-5 md:p-8">

                    <h2 className="font-black text-lg mb-6">
                        Order Items
                    </h2>

                    <div className="space-y-4">

                        {order.order_items?.map((item: OrderItem) => {
                            const artist = firstJoined(item.artists);

                            return (
                            <div
                                key={item.id}
                                className="border border-neutral-800 bg-neutral-950 p-4"
                            >
                                <div className="flex justify-between items-start gap-4">

                                    <div>

                                        <h3 className="font-semibold">
                                            {item.title}
                                        </h3>

                                        <div className="mt-2 text-sm text-neutral-400">

                                            {item.color_label && (
                                                <div>
                                                    Colour: {item.color_label}
                                                </div>
                                            )}

                                            {(item.size_label?.trim() || item.size) && (
                                                <div>
                                                    Size: {item.size_label?.trim() || item.size}
                                                </div>
                                            )}

                                            <div>
                                                Qty: {item.qty}
                                            </div>

                                        </div>

                                        {artist && (
                                            <div className="mt-3">

                                                <span className="
                                                    inline-flex
                                                    px-2
                                                    py-1
                                                    rounded-lg
                                                    text-xs
                                                    font-semibold
                                                    bg-red-600/20
                                                    text-red-400
                                                    border
                                                    border-red-600/30
                                                ">
                                                    {
                                                        artist.display_name
                                                    }
                                                </span>

                                            </div>
                                        )}

                                    </div>

                                    <div className="text-right">

                                        <div className="font-semibold">
                                            {money(
                                                (item.unit_price_cents ?? 0) *
                                                (item.qty ?? 0)
                                            )}
                                        </div>

                                        <div className="text-xs text-neutral-500 mt-1">
                                            {money(
                                                item.unit_price_cents ?? 0
                                            )} each
                                        </div>

                                    </div>

                                </div>

                                <form action={recordSupplierTax} className="mt-4 grid gap-3 border-t border-neutral-800 pt-4 md:grid-cols-[1fr_1fr_1.4fr_auto] md:items-end">
                                    <input type="hidden" name="order_id" value={order.id} />
                                    <input type="hidden" name="order_item_id" value={item.id} />
                                    <label className="text-xs font-bold uppercase tracking-[0.08em] text-neutral-400">
                                        Production cost ex GST
                                        <input
                                            name="supplier_cost_ex_gst"
                                            type="number"
                                            min="0"
                                            step="0.01"
                                            defaultValue={item.supplier_cost_ex_gst_cents == null ? "" : ((item.supplier_cost_ex_gst_cents - (item.supplier_postage_ex_gst_cents ?? 0)) / 100).toFixed(2)}
                                            required
                                            className="mt-2 w-full border border-neutral-700 bg-black px-3 py-2 text-white"
                                        />
                                    </label>
                                    <label className="text-xs font-bold uppercase tracking-[0.08em] text-neutral-400">
                                        Production GST
                                        <input
                                            name="supplier_cost_gst"
                                            type="number"
                                            min="0"
                                            step="0.01"
                                            defaultValue={item.supplier_cost_gst_cents == null ? "" : ((item.supplier_cost_gst_cents - (item.supplier_postage_gst_cents ?? 0)) / 100).toFixed(2)}
                                            required
                                            className="mt-2 w-full border border-neutral-700 bg-black px-3 py-2 text-white"
                                        />
                                    </label>
                                    {[
                                        { name: "supplier_postage_ex_gst", label: "Supplier postage ex GST", cents: item.supplier_postage_ex_gst_cents },
                                        { name: "supplier_postage_gst", label: "Supplier postage GST", cents: item.supplier_postage_gst_cents },
                                    ].map(({ name, label, cents }) => (
                                        <label key={name} className="text-xs font-bold uppercase text-neutral-400">
                                            {label}
                                            <input name={name} type="number" min="0" step="0.01" required
                                                defaultValue={cents == null ? "" : (cents / 100).toFixed(2)}
                                                className="mt-2 w-full border border-neutral-700 bg-black px-3 py-2 text-white" />
                                        </label>
                                    ))}
                                    <label className="text-xs font-bold uppercase tracking-[0.08em] text-neutral-400">
                                        Supplier tax invoice
                                        <input
                                            name="supplier_tax_invoice_reference"
                                            defaultValue={item.supplier_tax_invoice_reference ?? ""}
                                            placeholder="Invoice number or file reference"
                                            required
                                            className="mt-2 w-full border border-neutral-700 bg-black px-3 py-2 text-white"
                                        />
                                    </label>
                                    <button type="submit" className="border border-lime-400 px-4 py-2 text-xs font-black uppercase text-lime-300 hover:bg-lime-300 hover:text-black">
                                        Save supplier costs
                                    </button>
                                    {item.supplier_tax_recorded_at ? (
                                        <p className="text-xs text-lime-300 md:col-span-4">
                                            Recorded {new Date(item.supplier_tax_recorded_at).toLocaleString()} · Total supplier charge {money(item.supplier_cost_inc_gst_cents)}
                                        </p>
                                    ) : null}
                                </form>
                            </div>
                            );
                        })}

                    </div>

                </section>



                {/* Bottom Row */}

                <section className="grid gap-px bg-neutral-800 p-px lg:grid-cols-2">

                    {/* Tracking */}

                    <div className="bg-neutral-950 p-6">

                        <h2 className="font-black text-lg mb-4">
                            Tracking
                        </h2>

                        <div className="space-y-3">

                            <div>
                                <div className="text-neutral-500 text-sm">
                                    Carrier
                                </div>

                                <div>
                                    {order.tracking_carrier || "-"}
                                </div>
                            </div>

                            <div>
                                <div className="text-neutral-500 text-sm">
                                    Tracking Number
                                </div>

                                <div>
                                    {trackingUrl ? (
                                        <a
                                            href={trackingUrl}
                                            target="_blank"
                                            rel="noopener noreferrer"
                                            className="text-red-300 underline"
                                        >
                                            {order.tracking_code || "Track shipment"}
                                        </a>
                                    ) : (
                                        order.tracking_code || "-"
                                    )}
                                </div>
                            </div>

                            <div>
                                <div className="text-neutral-500 text-sm">
                                    Shipping Method
                                </div>

                                <div>
                                    {order.shipping_method || "-"}
                                </div>
                            </div>

                        </div>

                    </div>

                    {/* Totals */}

                    <div className="bg-neutral-950 p-6">

                        <h2 className="font-black text-lg mb-4">
                            Totals
                        </h2>

                        <div className="space-y-3">

                            <div className="flex justify-between">
                                <span className="text-neutral-500">
                                    Subtotal
                                </span>

                                <span>
                                    {money(itemsSubtotal)}
                                </span>
                            </div>

                            <div className="flex justify-between">
                                <span className="text-neutral-500">
                                    Shipping
                                </span>

                                <span>
                                    {money(calculatedShipping)}
                                </span>
                            </div>

                            <div className="flex justify-between">
                                <span className="text-neutral-500">
                                    Discount
                                </span>

                                <span>
                                    -{money(order.discount_cents)}
                                </span>
                            </div>

                            <div className="border-t border-neutral-800 pt-3 flex justify-between text-lg font-black">

                                <span>Total</span>

                                <span>
                                    {money(calculatedTotal)}
                                </span>

                            </div>
                            <form action={recordStripeFee} className="mt-4 space-y-2 border-t border-neutral-800 pt-4">
                                <input type="hidden" name="order_id" value={order.id} />
                                <label className="block text-sm text-neutral-400">
                                    Actual Stripe fee
                                    <input name="stripe_fee" type="number" min="0" step="0.01" required
                                        defaultValue={order.stripe_fee_cents == null ? "" : (order.stripe_fee_cents / 100).toFixed(2)}
                                        className="ml-2 w-24 border border-neutral-700 bg-black px-2 py-1 text-white" />
                                </label>
                                <button type="submit" className="border border-lime-400 px-3 py-1 text-sm text-lime-300">Save Stripe fee</button>
                                <p className="text-sm">Artist earnings: {money(artistEarnings)}</p>
                                <p className="text-sm">
                                    Cash contribution before sales GST adjustments:
                                    {" "}{costsComplete
                                        ? money(calculatedTotal - supplierCosts - artistEarnings - order.stripe_fee_cents)
                                        : "Enter supplier costs and Stripe fee"}
                                </p>
                            </form>

                            {order.tax_registered ? (
                                <div className="space-y-2 border-t border-neutral-800 pt-3 text-sm">
                                    <div className="flex justify-between text-neutral-400">
                                        <span>Net sales</span>
                                        <span>{money(order.net_cents)}</span>
                                    </div>
                                    <div className="flex justify-between text-neutral-400">
                                        <span>GST collected</span>
                                        <span>{money(order.gst_cents)}</span>
                                    </div>
                                    <div className="text-xs text-neutral-500">Gross total is GST-inclusive. ABN {order.seller_abn}</div>
                                </div>
                            ) : (
                                <div className="border-t border-neutral-800 pt-3 text-xs text-neutral-500">Order created before GST registration applied.</div>
                            )}

                        </div>

                    </div>

                    <div className="bg-neutral-950 p-6">

                        <h2 className="font-black text-lg mb-4">
                            Status Timeline
                        </h2>

                        {timeline.length === 0 ? (
                            <p className="text-sm text-neutral-400">
                                No status events recorded.
                            </p>
                        ) : (
                            <div className="space-y-3">
                                {timeline.map((event) => (
                                    <div
                                        key={event.id}
                                        className="border border-neutral-800 bg-black p-3"
                                    >
                                        <div className="flex items-center justify-between gap-3">
                                            <div className="text-sm font-semibold">
                                                {event.from_status || "created"} → {event.to_status}
                                            </div>
                                            <div className="text-xs text-neutral-500">
                                                {new Date(event.created_at).toLocaleString()}
                                            </div>
                                        </div>
                                        <div className="mt-1 text-xs text-neutral-400">
                                            {event.reason || "status_update"}
                                        </div>
                                        {event.metadata?.trackingNumber || event.metadata?.carrier ? (
                                            <div className="mt-2 text-xs text-neutral-300">
                                                Tracking: {String(event.metadata.trackingNumber ?? "-")}
                                                {" · "}
                                                Carrier: {String(event.metadata.carrier ?? "-")}
                                            </div>
                                        ) : null}
                                    </div>
                                ))}
                            </div>

                        )}

                    </div>

                </section>

            </div>

        </main>
    );
}
