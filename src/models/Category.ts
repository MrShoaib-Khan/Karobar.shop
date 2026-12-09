import { Schema, type HydratedDocument, type Types } from "mongoose";

import { defineModel, type Timestamps } from "./shared";

export interface ICategory extends Timestamps {
  _id: Types.ObjectId;
  sellerId: Types.ObjectId;
  name: string;
  /** Unique per seller. */
  slug: string;
  description?: string;
  parentId?: Types.ObjectId | null;
  imageFileId?: Types.ObjectId | null;
  sortOrder: number;
  isActive: boolean;
}

export type CategoryDoc = HydratedDocument<ICategory>;

const categorySchema = new Schema<ICategory>(
  {
    sellerId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    name: { type: String, required: true, trim: true, maxlength: 80 },
    slug: { type: String, required: true, trim: true, lowercase: true, maxlength: 100 },
    description: { type: String, trim: true, maxlength: 500 },
    parentId: { type: Schema.Types.ObjectId, ref: "Category", default: null },
    imageFileId: { type: Schema.Types.ObjectId, default: null },
    sortOrder: { type: Number, default: 0 },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true, versionKey: false }
);

categorySchema.index({ sellerId: 1, slug: 1 }, { unique: true });
categorySchema.index({ sellerId: 1, sortOrder: 1, name: 1 });

const Category = defineModel<ICategory>("Category", categorySchema);
export { Category };
export default Category;
