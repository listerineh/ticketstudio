/**
 * The type a path built at runtime (a localized href, a page's URL with its search) is cast to
 * before `resolve()` from `$app/paths`, which only adds the base path to a pathname.
 *
 * `Path` from `$app/types` is the union of every route's pathname, and `resolve()` takes one
 * argument tuple per member. From 26 routes (the admin console's, F6 slice a) TypeScript no
 * longer relates a value of the whole union to that union of tuples, and `resolve(x as Path)`
 * fails to type-check. A runtime path was never checked against the routes anyway (the cast
 * said so), so it is typed as the root, which `resolve()` takes as it is.
 */
export type Href = '/';
