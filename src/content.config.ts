import { defineCollection, z } from 'astro:content';
import { glob } from 'astro/loaders';

const blogSchema = z.object({
  title: z.string(),
  date: z.coerce.date(),
  description: z.string().optional(),
  tags: z.array(z.string()).default([]),
  series: z.string().optional(),
  series_order: z.number().optional(),
  draft: z.boolean().default(false),
});

const articleSchema = blogSchema.extend({
  category: z.enum(['hands-on', 'rag', 'ai-agent', 'cloud', 'architecture', 'other']),
  verified_date: z.coerce.date().optional(),
  fleet_checked_date: z.coerce.date().optional(),
  target_version: z.string().optional(),
  duration_min_actual: z.number().optional(),
  cost_yen_actual: z.number().optional(),
  source_material: z.string().optional(),
});

const blog = defineCollection({
  loader: glob({ pattern: '**/*.{md,mdx}', base: './src/content/blog' }),
  schema: blogSchema,
});

const articles = defineCollection({
  loader: glob({ pattern: '**/*.{md,mdx}', base: './src/content/articles' }),
  schema: articleSchema,
});

export const collections = { blog, articles };
