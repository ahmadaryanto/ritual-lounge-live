// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

interface ITEEServiceRegistry {
    function pickServiceByCapability(
        uint8 capability,
        bool checkValidity,
        uint256 seed,
        uint256 maxProbes
    ) external view returns (address teeAddress, bool found);
}

contract RitualLoungeChat {
    address public constant LLM_PRECOMPILE = 0x0000000000000000000000000000000000000802;
    address public constant TEE_SERVICE_REGISTRY = 0x9644e8562cE0Fe12b4deeC4163c064A8862Bf47F;

    string public constant MODEL = "zai-org/GLM-4.7-FP8";
    uint8 public constant CAPABILITY_LLM = 1;

    struct StorageRef {
        string platform;
        string path;
        string keyRef;
    }

    struct PromptRequest {
        address sender;
        string room;
        string aliasName;
        string prompt;
        string model;
        bool stream;
        uint256 createdAtBlock;
    }

    mapping(uint256 => PromptRequest) public requests;
    mapping(uint256 => address) public roomMessageSenders;
    mapping(uint256 => string) public roomMessageAliases;
    mapping(uint256 => string) public roomMessages;
    mapping(bytes32 => uint256) public roomPromptCounts;
    mapping(bytes32 => uint256) public roomCompletionCounts;
    mapping(bytes32 => uint256) public roomMessageCounts;

    uint256 public nextRequestId = 1;
    uint256 public nextMessageId = 1;

    event RoomMessagePosted(
        uint256 indexed messageId,
        address indexed sender,
        string room,
        string aliasName,
        string content
    );

    event PromptRegistered(
        uint256 indexed requestId,
        address indexed sender,
        string room,
        string aliasName,
        string prompt
    );

    event CompletionSettled(
        uint256 indexed requestId,
        string room,
        string aliasName,
        string content,
        string model
    );

    event CompletionFailed(
        uint256 indexed requestId,
        string room,
        string aliasName,
        string errorMessage
    );

    function resolveSuggestedExecutor(uint256 seed) external view returns (address executor, bool found) {
        return ITEEServiceRegistry(TEE_SERVICE_REGISTRY).pickServiceByCapability(CAPABILITY_LLM, true, seed, 6);
    }

    function sendPrompt(
        string calldata room,
        address executor,
        uint256 ttl,
        bool stream,
        string calldata aliasName,
        string calldata prompt
    ) external returns (uint256 requestId) {
        require(bytes(room).length > 0, "room required");
        require(bytes(aliasName).length > 0, "alias required");
        require(bytes(prompt).length > 0, "prompt required");
        require(executor != address(0), "executor required");
        require(ttl >= 60 && ttl <= 500, "ttl out of range");

        requestId = nextRequestId++;
        requests[requestId] = PromptRequest({
            sender: msg.sender,
            room: room,
            aliasName: aliasName,
            prompt: prompt,
            model: MODEL,
            stream: stream,
            createdAtBlock: block.number
        });

        roomPromptCounts[_roomKey(room)] += 1;
        emit PromptRegistered(requestId, msg.sender, room, aliasName, prompt);

        bytes memory llmInput = abi.encode(
            executor,
            new bytes[](0),
            ttl,
            new bytes[](0),
            bytes(""),
            _messagesJson(room, aliasName, prompt),
            MODEL,
            int256(0),
            "",
            false,
            int256(4096),
            "",
            "",
            uint256(1),
            true,
            int256(0),
            "medium",
            bytes(""),
            int256(-1),
            "auto",
            "",
            stream,
            int256(700),
            bytes(""),
            bytes(""),
            int256(-1),
            int256(1000),
            "",
            false,
            _emptyStorageRef()
        );

        (bool ok, bytes memory rawOutput) = LLM_PRECOMPILE.call(llmInput);
        require(ok, "llm call failed");

        _settleCompletion(requestId, rawOutput);
    }

    function postMessage(
        string calldata room,
        string calldata aliasName,
        string calldata content
    ) external returns (uint256 messageId) {
        require(bytes(room).length > 0, "room required");
        require(bytes(aliasName).length > 0, "alias required");
        require(bytes(content).length > 0, "content required");

        messageId = nextMessageId++;
        roomMessageSenders[messageId] = msg.sender;
        roomMessageAliases[messageId] = aliasName;
        roomMessages[messageId] = content;
        roomMessageCounts[_roomKey(room)] += 1;

        emit RoomMessagePosted(messageId, msg.sender, room, aliasName, content);
    }

    function getRoomSnapshot(
        string calldata room
    ) external view returns (uint256 messageCount, uint256 promptCount, uint256 completionCount) {
        bytes32 roomKey = _roomKey(room);
        return (roomMessageCounts[roomKey], roomPromptCounts[roomKey], roomCompletionCounts[roomKey]);
    }

    function _settleCompletion(uint256 requestId, bytes memory rawOutput) internal {
        PromptRequest memory request = requests[requestId];

        (, bytes memory actualOutput) = abi.decode(rawOutput, (bytes, bytes));
        (
            bool hasError,
            bytes memory completionData,
            bytes memory modelMetadata,
            string memory errorMessage,
            StorageRef memory updatedHistory
        ) = abi.decode(
            actualOutput,
            (bool, bytes, bytes, string, StorageRef)
        );

        modelMetadata;
        updatedHistory;

        if (hasError) {
            emit CompletionFailed(requestId, request.room, request.aliasName, errorMessage);
            return;
        }

        string memory content = _decodeCompletionContent(completionData);
        roomCompletionCounts[_roomKey(request.room)] += 1;
        emit CompletionSettled(requestId, request.room, request.aliasName, content, request.model);
    }

    function _decodeCompletionContent(bytes memory completionData) internal pure returns (string memory) {
        (
            string memory completionId,
            string memory completionType,
            uint256 createdAt,
            string memory modelName,
            string memory serviceTier,
            string memory systemFingerprint,
            uint256 choiceCount,
            bytes[] memory choicesData,
            bytes memory usageData
        ) = abi.decode(completionData, (string, string, uint256, string, string, string, uint256, bytes[], bytes));

        completionId;
        completionType;
        createdAt;
        modelName;
        serviceTier;
        systemFingerprint;
        choiceCount;
        usageData;

        if (choicesData.length == 0) {
            return "";
        }

        (, , bytes memory messageData) = abi.decode(choicesData[0], (uint256, string, bytes));
        (, string memory content, , , ) = abi.decode(messageData, (string, string, string, uint256, bytes[]));
        return content;
    }

    function _messagesJson(
        string calldata room,
        string calldata aliasName,
        string calldata prompt
    ) internal pure returns (string memory) {
        return string(
            abi.encodePacked(
                '[{"role":"system","content":"You are the Ritual Lounge oracle. Respond for a public group chat. Keep the energy social, concise, and on-topic."},',
                '{"role":"user","content":"Room: ',
                _escapeJson(room),
                ' | Alias: ',
                _escapeJson(aliasName),
                ' | Prompt: ',
                _escapeJson(prompt),
                '"}]'
            )
        );
    }

    function _emptyStorageRef() internal pure returns (StorageRef memory emptyRef) {
        emptyRef.platform = "";
        emptyRef.path = "";
        emptyRef.keyRef = "";
    }

    function _roomKey(string memory room) internal pure returns (bytes32) {
        return keccak256(bytes(room));
    }

    function _escapeJson(string memory value) internal pure returns (string memory) {
        bytes memory source = bytes(value);
        bytes memory escaped = new bytes(source.length * 2);
        uint256 cursor;

        for (uint256 i = 0; i < source.length; i++) {
            bytes1 char = source[i];

            if (char == bytes1("\\") || char == bytes1('"')) {
                escaped[cursor++] = bytes1("\\");
                escaped[cursor++] = char;
            } else if (char == bytes1("\n")) {
                escaped[cursor++] = bytes1("\\");
                escaped[cursor++] = bytes1("n");
            } else if (char == bytes1("\r")) {
                escaped[cursor++] = bytes1("\\");
                escaped[cursor++] = bytes1("r");
            } else if (char == bytes1("\t")) {
                escaped[cursor++] = bytes1("\\");
                escaped[cursor++] = bytes1("t");
            } else {
                escaped[cursor++] = char;
            }
        }

        bytes memory trimmed = new bytes(cursor);
        for (uint256 j = 0; j < cursor; j++) {
            trimmed[j] = escaped[j];
        }

        return string(trimmed);
    }
}
