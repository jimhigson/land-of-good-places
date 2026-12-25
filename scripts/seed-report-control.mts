/**
 * **The control for `check:seed-pool`'s end-to-end clause.** Deliberately
 * reports a *random* park, as the broken code did when the pool had many.
 *
 * `check-seed-pool.mts` boots this the same number of times it boots
 * `seed-report.mts`, and **fails if these runs all agree** — because a
 * "six fresh harnesses built the same park" clause is worth nothing unless it
 * has been shown able to notice when they do not. This repo has shipped
 * several green checks that were incapable of failing; a repetition test is an
 * especially easy one to get wrong, since the reassuring answer is also the
 * answer you get when the comparison is broken.
 *
 * It draws from sixteen numbers of its own rather than the pool, which has one
 * park for now (`SUPPORTED_PARK_SEEDS`) and would always agree with itself.
 */
process.stdout.write(`${Math.floor(Math.random() * 16)} drawn`);
