alter table public.product_images
    add column if not exists color_label text;

create index if not exists product_images_product_color_sort_idx
    on public.product_images (product_id, color_label, sort_order);
