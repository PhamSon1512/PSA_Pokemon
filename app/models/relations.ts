import { defineRelations } from 'drizzle-orm';
import { badges } from './badge';
import { cards } from './card';
import { categories } from './category';
import { featuredItems } from './featured_item';
import { gradingEvents, gradingItems, gradingSubmissions } from './grading';
import { media } from './media';
import { deliveryRequestItems, deliveryRequests, mysteryPackCards, mysteryPacks, mysteryPulls, userMysteryCards } from './mystery';
import { notifications } from './notification';
import { orderItems, orders } from './order';
import { orderEvents } from './order_event';
import { paymentAccounts } from './payment_account';
import { posts } from './post';
import { products } from './product';
import { productBadgeAssignments } from './product_badge_assignment';
import { productVariants } from './product_variant';
import { permissions, rolePermissions, roles } from './rbac';
import { testimonials } from './testimonial';
import { users } from './user';
import { walletTopups, walletTransactions } from './wallet';

export const schemaRelations = defineRelations(
  {
    roles,
    permissions,
    rolePermissions,
    users,
    media,
    cards,
    products,
    productVariants,
    posts,
    orders,
    orderItems,
    categories,
    badges,
    productBadgeAssignments,
    testimonials,
    featuredItems,
    notifications,
    paymentAccounts,
    orderEvents,
    gradingSubmissions,
    gradingItems,
    gradingEvents,
    walletTopups,
    walletTransactions,
    mysteryPacks,
    mysteryPackCards,
    mysteryPulls,
    userMysteryCards,
    deliveryRequests,
    deliveryRequestItems,
  },
  (helpers) => ({
    // roles has many rolePermissions
    roles: {
      rolePermissions: helpers.many.rolePermissions(),
    },

    // permissions has many rolePermissions
    permissions: {
      rolePermissions: helpers.many.rolePermissions(),
    },

    // rolePermissions belongs to one role and one permission
    rolePermissions: {
      role: helpers.one.roles({
        from: helpers.rolePermissions.roleSlug,
        to: helpers.roles.slug,
      }),
      permission: helpers.one.permissions({
        from: helpers.rolePermissions.permissionId,
        to: helpers.permissions.id,
      }),
    },

    // users belongs to one role (via role slug FK), has many media, cards, notifications
    users: {
      roleData: helpers.one.roles({
        from: helpers.users.role,
        to: helpers.roles.slug,
      }),
      media: helpers.many.media({ alias: 'media_uploader' }),
      cards: helpers.many.cards({ alias: 'card_creator' }),
      notifications: helpers.many.notifications(),
      walletTopups: helpers.many.walletTopups({ alias: 'topup_owner' }),
      walletTransactions: helpers.many.walletTransactions({ alias: 'wallet_tx_owner' }),
      mysteryCards: helpers.many.userMysteryCards(),
      deliveryRequests: helpers.many.deliveryRequests({ alias: 'delivery_owner' }),
    },

    // media belongs to one user (uploader) and one user (last updater/deleter)
    media: {
      uploader: helpers.one.users({
        from: helpers.media.createdBy,
        to: helpers.users.id,
        alias: 'media_uploader',
      }),
      updater: helpers.one.users({
        from: helpers.media.updatedBy,
        to: helpers.users.id,
        alias: 'media_updater',
      }),
      deleter: helpers.one.users({
        from: helpers.media.deletedBy,
        to: helpers.users.id,
        alias: 'media_deleter',
      }),
    },

    cards: {
      creator: helpers.one.users({
        from: helpers.cards.createdBy,
        to: helpers.users.id,
        alias: 'card_creator',
      }),
      updater: helpers.one.users({
        from: helpers.cards.updatedBy,
        to: helpers.users.id,
        alias: 'card_updater',
      }),
      deleter: helpers.one.users({
        from: helpers.cards.deletedBy,
        to: helpers.users.id,
        alias: 'card_deleter',
      }),
    },

    categories: {
      products: helpers.many.products(),
    },

    badges: {
      productAssignments: helpers.many.productBadgeAssignments(),
    },

    products: {
      categoryData: helpers.one.categories({
        from: helpers.products.categoryId,
        to: helpers.categories.id,
      }),
      variants: helpers.many.productVariants(),
      badgeAssignments: helpers.many.productBadgeAssignments(),
      creator: helpers.one.users({
        from: helpers.products.createdBy,
        to: helpers.users.id,
        alias: 'product_creator',
      }),
    },

    productBadgeAssignments: {
      product: helpers.one.products({
        from: helpers.productBadgeAssignments.productId,
        to: helpers.products.id,
      }),
      badge: helpers.one.badges({
        from: helpers.productBadgeAssignments.badgeId,
        to: helpers.badges.id,
      }),
    },

    productVariants: {
      product: helpers.one.products({
        from: helpers.productVariants.productId,
        to: helpers.products.id,
      }),
      creator: helpers.one.users({
        from: helpers.productVariants.createdBy,
        to: helpers.users.id,
        alias: 'variant_creator',
      }),
    },

    posts: {
      author: helpers.one.users({
        from: helpers.posts.authorId,
        to: helpers.users.id,
      }),
    },

    orders: {
      user: helpers.one.users({
        from: helpers.orders.userId,
        to: helpers.users.id,
      }),
      items: helpers.many.orderItems(),
    },

    orderItems: {
      order: helpers.one.orders({
        from: helpers.orderItems.orderId,
        to: helpers.orders.id,
      }),
      product: helpers.one.products({
        from: helpers.orderItems.productId,
        to: helpers.products.id,
      }),
    },

    testimonials: {
      creator: helpers.one.users({
        from: helpers.testimonials.createdBy,
        to: helpers.users.id,
      }),
    },

    featuredItems: {
      creator: helpers.one.users({
        from: helpers.featuredItems.createdBy,
        to: helpers.users.id,
      }),
    },

    notifications: {
      user: helpers.one.users({
        from: helpers.notifications.userId,
        to: helpers.users.id,
      }),
    },

    orderEvents: {
      order: helpers.one.orders({
        from: helpers.orderEvents.orderId,
        to: helpers.orders.id,
      }),
    },

    gradingSubmissions: {
      user: helpers.one.users({
        from: helpers.gradingSubmissions.userId,
        to: helpers.users.id,
      }),
      items: helpers.many.gradingItems(),
      events: helpers.many.gradingEvents(),
    },

    gradingItems: {
      submission: helpers.one.gradingSubmissions({
        from: helpers.gradingItems.submissionId,
        to: helpers.gradingSubmissions.id,
      }),
      cardRecord: helpers.one.cards({
        from: helpers.gradingItems.cardRecordId,
        to: helpers.cards.id,
      }),
    },

    gradingEvents: {
      submission: helpers.one.gradingSubmissions({
        from: helpers.gradingEvents.submissionId,
        to: helpers.gradingSubmissions.id,
      }),
    },
    walletTopups: {
      user: helpers.one.users({
        from: helpers.walletTopups.userId,
        to: helpers.users.id,
        alias: 'topup_owner',
      }),
      paymentAccount: helpers.one.paymentAccounts({
        from: helpers.walletTopups.paymentAccountId,
        to: helpers.paymentAccounts.id,
      }),
      reviewer: helpers.one.users({
        from: helpers.walletTopups.reviewedBy,
        to: helpers.users.id,
        alias: 'topup_reviewer',
      }),
    },

    walletTransactions: {
      user: helpers.one.users({
        from: helpers.walletTransactions.userId,
        to: helpers.users.id,
        alias: 'wallet_tx_owner',
      }),
    },

    mysteryPacks: {
      cards: helpers.many.mysteryPackCards(),
      pulls: helpers.many.mysteryPulls(),
    },

    mysteryPackCards: {
      pack: helpers.one.mysteryPacks({
        from: helpers.mysteryPackCards.packId,
        to: helpers.mysteryPacks.id,
      }),
    },

    mysteryPulls: {
      user: helpers.one.users({
        from: helpers.mysteryPulls.userId,
        to: helpers.users.id,
      }),
      pack: helpers.one.mysteryPacks({
        from: helpers.mysteryPulls.packId,
        to: helpers.mysteryPacks.id,
      }),
      packCard: helpers.one.mysteryPackCards({
        from: helpers.mysteryPulls.packCardId,
        to: helpers.mysteryPackCards.id,
      }),
    },

    userMysteryCards: {
      user: helpers.one.users({
        from: helpers.userMysteryCards.userId,
        to: helpers.users.id,
      }),
      pull: helpers.one.mysteryPulls({
        from: helpers.userMysteryCards.pullId,
        to: helpers.mysteryPulls.id,
      }),
      pack: helpers.one.mysteryPacks({
        from: helpers.userMysteryCards.packId,
        to: helpers.mysteryPacks.id,
      }),
      deliveryRequest: helpers.one.deliveryRequests({
        from: helpers.userMysteryCards.deliveryRequestId,
        to: helpers.deliveryRequests.id,
      }),
    },

    deliveryRequests: {
      user: helpers.one.users({
        from: helpers.deliveryRequests.userId,
        to: helpers.users.id,
        alias: 'delivery_owner',
      }),
      items: helpers.many.deliveryRequestItems(),
    },

    deliveryRequestItems: {
      request: helpers.one.deliveryRequests({
        from: helpers.deliveryRequestItems.requestId,
        to: helpers.deliveryRequests.id,
      }),
      userCard: helpers.one.userMysteryCards({
        from: helpers.deliveryRequestItems.userCardId,
        to: helpers.userMysteryCards.id,
      }),
    },
  }),
);
