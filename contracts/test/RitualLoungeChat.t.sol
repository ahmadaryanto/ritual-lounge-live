// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import "forge-std/Test.sol";
import "../src/RitualLoungeChat.sol";

contract RitualLoungeChatHarness is RitualLoungeChat {
    function decodeContent(bytes memory completionData) external pure returns (string memory) {
        return _decodeCompletionContent(completionData);
    }
}

contract RitualLoungeChatTest is Test {
    RitualLoungeChatHarness internal harness;

    function setUp() public {
        harness = new RitualLoungeChatHarness();
    }

    function testDecodeCompletionContent() public {
        bytes[] memory choices = new bytes[](1);
        bytes memory messageData = abi.encode("assistant", "hello lounge", "", uint256(0), new bytes[](0));
        choices[0] = abi.encode(uint256(0), "stop", messageData);

        bytes memory completionData = abi.encode(
            "chatcmpl-1",
            "chat.completion",
            uint256(0),
            "zai-org/GLM-4.7-FP8",
            "",
            "",
            uint256(0),
            choices,
            abi.encode(uint256(1), uint256(2), uint256(3))
        );

        assertEq(harness.decodeContent(completionData), "hello lounge");
    }

    function testRoomSnapshotStartsEmpty() public view {
        (uint256 messageCount, uint256 promptCount, uint256 completionCount) = harness.getRoomSnapshot("main-lounge");
        assertEq(messageCount, 0);
        assertEq(promptCount, 0);
        assertEq(completionCount, 0);
    }

    function testPostMessageIncrementsRoomMessages() public {
        uint256 messageId = harness.postMessage("main-lounge", "josh", "hello room");
        assertEq(messageId, 1);

        (uint256 messageCount, uint256 promptCount, uint256 completionCount) = harness.getRoomSnapshot("main-lounge");
        assertEq(messageCount, 1);
        assertEq(promptCount, 0);
        assertEq(completionCount, 0);
        assertEq(harness.roomMessageSenders(1), address(this));
    }
}
