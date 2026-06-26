// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import "forge-std/Script.sol";
import "forge-std/console2.sol";
import "../src/RitualLoungeChat.sol";

contract DeployScript is Script {
    function run() external {
        uint256 deployerPrivateKey = vm.envUint("PRIVATE_KEY");

        vm.startBroadcast(deployerPrivateKey);
        RitualLoungeChat lounge = new RitualLoungeChat();
        vm.stopBroadcast();

        console2.log("RitualLoungeChat deployed to", address(lounge));
    }
}
