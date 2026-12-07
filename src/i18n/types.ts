import type { enMessages } from './en';

type DeepStringRecord<T> = {
  [K in keyof T]: T[K] extends string ? string : DeepStringRecord<T[K]>;
};

export type TranslationDictionary = DeepStringRecord<typeof enMessages>;

type NestedKeyOf<Obj, Prefix extends string = ''> = {
  [K in Extract<keyof Obj, string>]: Obj[K] extends string
    ? `${Prefix}${K}`
    : NestedKeyOf<Obj[K], `${Prefix}${K}.`>;
}[Extract<keyof Obj, string>];

export type TranslationKey = NestedKeyOf<typeof enMessages>;
