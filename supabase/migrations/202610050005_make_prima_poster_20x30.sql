-- Make 20 x 30 inches the only Prima poster size.
-- Glossy and matte remain available as finishes for the same vertical format.

update public.supplier_catalog_products
set
    sizes = jsonb_build_array('20" x 30" (Vertical)'),
    production_data = coalesce(production_data, '{}'::jsonb) || jsonb_build_object(
        'canonical_design_variant_id', 81396,
        'canonical_print_width', 6059,
        'canonical_print_height', 9059,
        'variant_print_areas', jsonb_build_object(
            '81396', jsonb_build_object(
                'width', 6059,
                'height', 9059,
                'orientation', 'vertical',
                'size', '20" x 30" (Vertical)'
            ),
            '81397', jsonb_build_object(
                'width', 6059,
                'height', 9059,
                'orientation', 'vertical',
                'size', '20" x 30" (Vertical)'
            )
        ),
        'notes', jsonb_build_array(
            'Single-sided, full-bleed vertical poster product.',
            'Available in one 20 x 30 inch vertical size.',
            'Glossy and matte finishes use the same exact output dimensions.'
        ),
        'orientation', 'vertical',
        'retail_size_map', jsonb_build_object(
            '20" x 30" (Vertical)', '20 x 30 in'
        ),
        'customer_info', jsonb_build_object(
            'about', 'Thick premium-paper posters bring artwork to life in a statement-size 20 x 30 inch vertical format. Choose high-gloss 200 gsm paper for extra colour punch or smooth 300 gsm matte paper for a softer, low-reflection finish.',
            'features', jsonb_build_array(
                jsonb_build_object(
                    'title', 'Glossy or matte finish',
                    'description', 'Choose vivid high-gloss 200 gsm paper or smooth 300 gsm matte paper with restrained reflection.'
                ),
                jsonb_build_object(
                    'title', 'Vibrant colour reproduction',
                    'description', 'High-definition digital printing produces bright, crisp colour that matches detailed artwork.'
                ),
                jsonb_build_object(
                    'title', 'Premium paper stock',
                    'description', 'Substantial paper gives artwork a polished finish while remaining easy to frame or display.'
                ),
                jsonb_build_object(
                    'title', '20 x 30 inch vertical format',
                    'description', 'A classic portrait poster proportion gives gig artwork a strong wall presence.'
                ),
                jsonb_build_object(
                    'title', 'Unframed',
                    'description', 'The poster arrives without a frame, ready for the customer to display their way.'
                )
            ),
            'care_instructions', jsonb_build_array(
                'Remove dust gently with a clean, soft, dry cloth',
                'Handle by the edges with clean, dry hands to reduce marks on the printed surface',
                'Keep away from moisture and do not apply cleaner directly to the paper',
                'If displayed behind acrylic or glass, apply cleaner to the cloth rather than toward the poster'
            ),
            'size_guide', jsonb_build_object(
                'unit', 'cm',
                'measurement_note', 'Measurements refer to the finished 20 x 30 inch vertical poster.',
                'length_label', 'Height',
                'measurements', jsonb_build_array(
                    jsonb_build_object(
                        'size', '20" x 30" (Vertical)',
                        'width', 50.8,
                        'length', 76.2
                    )
                )
            )
        )
    ),
    updated_at = now()
where supplier = 'printify'
  and supplier_product_id = '1079'
  and supplier_provider_name = 'Prima Printing';

update public.supplier_catalog_variants variant
set
    is_enabled = variant.supplier_variant_id in ('81396', '81397'),
    size_label = case
        when variant.supplier_variant_id in ('81396', '81397') then '20" x 30" (Vertical)'
        else variant.size_label
    end,
    updated_at = now()
from public.supplier_catalog_products product
where product.id = variant.catalog_product_id
  and product.supplier = 'printify'
  and product.supplier_product_id = '1079'
  and variant.supplier_variant_id between '81390' and '81401';
