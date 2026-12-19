use snforge_std::{
    ContractClassTrait, DeclareResultTrait, EventSpyAssertionsTrait, declare, spy_events,
    start_cheat_block_timestamp, start_cheat_caller_address, stop_cheat_caller_address,
};
use starkforge_contracts::game_registry::GameRegistry::{Event, GamePublished, ScoreSubmitted};
use starkforge_contracts::game_registry::{
    GameInfo, IGameRegistryDispatcher, IGameRegistryDispatcherTrait, MAX_SCORE,
};
use starknet::ContractAddress;

// A catalog UUID (dashes removed) and a SHA-256 content hash, as the app will send them.
const GAME_ID: felt252 = 0x3f2b8c1e9a4d4e7b8c6f1a2b3c4d5e6f;
const CONTENT_HASH: u256 = 0x9f86d081884c7d659a2feaa0c55ad015a3bf4f1b2b0b822cd15d6c15b0f00a08;

fn creator() -> ContractAddress {
    0xC0FFEE.try_into().unwrap()
}

fn player() -> ContractAddress {
    0xB0B.try_into().unwrap()
}

fn deploy() -> IGameRegistryDispatcher {
    let class = declare("GameRegistry").unwrap().contract_class();
    let (address, _) = class.deploy(@array![]).unwrap();
    IGameRegistryDispatcher { contract_address: address }
}

fn publish(registry: IGameRegistryDispatcher, game_id: felt252, as_: ContractAddress) {
    start_cheat_caller_address(registry.contract_address, as_);
    registry.publish_game(game_id, CONTENT_HASH);
    stop_cheat_caller_address(registry.contract_address);
}

fn score(registry: IGameRegistryDispatcher, value: u64, as_: ContractAddress) {
    start_cheat_caller_address(registry.contract_address, as_);
    registry.submit_score(GAME_ID, value);
    stop_cheat_caller_address(registry.contract_address);
}

#[test]
fn publish_records_creator_hash_and_time() {
    let registry = deploy();
    let mut spy = spy_events();
    start_cheat_block_timestamp(registry.contract_address, 1_766_000_000);

    assert!(!registry.is_published(GAME_ID));
    publish(registry, GAME_ID, creator());

    assert!(registry.is_published(GAME_ID));
    assert_eq!(
        registry.get_game(GAME_ID),
        GameInfo { creator: creator(), content_hash: CONTENT_HASH, published_at: 1_766_000_000 },
    );
    assert_eq!(registry.game_count(), 1);
    spy
        .assert_emitted(
            @array![
                (
                    registry.contract_address,
                    Event::GamePublished(
                        GamePublished {
                            game_id: GAME_ID, creator: creator(), content_hash: CONTENT_HASH,
                        },
                    ),
                ),
            ],
        );
}

#[test]
#[should_panic(expected: 'GAME_ALREADY_PUBLISHED')]
fn same_game_id_cannot_be_published_twice() {
    let registry = deploy();
    publish(registry, GAME_ID, creator());
    // Even a different caller cannot overwrite the original creator.
    publish(registry, GAME_ID, player());
}

#[test]
#[should_panic(expected: 'GAME_ID_ZERO')]
fn zero_game_id_is_rejected() {
    let registry = deploy();
    publish(registry, 0, creator());
}

#[test]
#[should_panic(expected: 'CONTENT_HASH_ZERO')]
fn zero_content_hash_is_rejected() {
    let registry = deploy();
    start_cheat_caller_address(registry.contract_address, creator());
    registry.publish_game(GAME_ID, 0);
}

#[test]
#[should_panic(expected: 'GAME_NOT_FOUND')]
fn get_game_panics_for_unknown_game() {
    let registry = deploy();
    registry.get_game(GAME_ID);
}

#[test]
#[should_panic(expected: 'GAME_NOT_FOUND')]
fn score_requires_a_published_game() {
    let registry = deploy();
    score(registry, 10, player());
}

#[test]
#[should_panic(expected: 'SCORE_TOO_HIGH')]
fn score_above_cap_is_rejected() {
    let registry = deploy();
    publish(registry, GAME_ID, creator());
    score(registry, MAX_SCORE + 1, player());
}

#[test]
fn best_score_only_goes_up_and_every_submission_counts() {
    let registry = deploy();
    publish(registry, GAME_ID, creator());
    let mut spy = spy_events();

    score(registry, 120, player());
    score(registry, 80, player());
    score(registry, MAX_SCORE, player());

    assert_eq!(registry.best_score(GAME_ID, player()), MAX_SCORE);
    assert_eq!(registry.score_count(GAME_ID), 3);
    spy
        .assert_emitted(
            @array![
                (
                    registry.contract_address,
                    Event::ScoreSubmitted(
                        ScoreSubmitted {
                            game_id: GAME_ID, player: player(), score: 120, new_best: true
                        },
                    ),
                ),
                (
                    registry.contract_address,
                    Event::ScoreSubmitted(
                        ScoreSubmitted {
                            game_id: GAME_ID, player: player(), score: 80, new_best: false
                        },
                    ),
                ),
            ],
        );
}

#[test]
fn scores_are_tracked_per_player_and_creator_can_play() {
    let registry = deploy();
    publish(registry, GAME_ID, creator());

    score(registry, 50, player());
    score(registry, 70, creator());

    assert_eq!(registry.best_score(GAME_ID, player()), 50);
    assert_eq!(registry.best_score(GAME_ID, creator()), 70);
    assert_eq!(registry.score_count(GAME_ID), 2);
}

#[test]
fn zero_score_is_counted_but_not_a_new_best() {
    let registry = deploy();
    publish(registry, GAME_ID, creator());
    let mut spy = spy_events();

    score(registry, 0, player());

    assert_eq!(registry.best_score(GAME_ID, player()), 0);
    assert_eq!(registry.score_count(GAME_ID), 1);
    spy
        .assert_emitted(
            @array![
                (
                    registry.contract_address,
                    Event::ScoreSubmitted(
                        ScoreSubmitted {
                            game_id: GAME_ID, player: player(), score: 0, new_best: false
                        },
                    ),
                ),
            ],
        );
}

#[test]
fn games_are_independent() {
    let registry = deploy();
    let other: felt252 = 0x11112222333344445555666677778888;
    publish(registry, GAME_ID, creator());
    publish(registry, other, player());

    assert_eq!(registry.game_count(), 2);
    assert_eq!(registry.get_game(other).creator, player());
    score(registry, 5, player());
    assert_eq!(registry.score_count(other), 0);
    assert_eq!(registry.best_score(other, player()), 0);
}
